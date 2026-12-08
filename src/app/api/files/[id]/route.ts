import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { isInlineSafeMime, readUploadedBytes } from "@/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const uuidSchema = z.string().uuid();

export async function GET(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) return badRequest("Некорректный ID файла", 400);

    const file = await prisma.storedFile.findUnique({ where: { id } });
    if (!file) return badRequest("Файл не найден", 404);

    let allowed = false;
    if (file.projectId) {
      allowed = Boolean(await requireMembership(file.projectId, user.id));
    } else if (file.scope === "company") {
      allowed = Boolean(await prisma.companyMember.findFirst({ where: { userId: user.id } }));
    } else if (file.uploadedById === user.id) {
      allowed = true;
    }

    if (!allowed) {
      const fileUrl = `/api/files/${file.id}`;
      const sharedRefs = await prisma.$queryRaw<{ scope: string; project_id: string | null; task_id: string | null }[]>`
        SELECT scope, project_id, task_id FROM comments
        WHERE attachments::text LIKE ${`%${fileUrl}%`}
        LIMIT 25
      `;
      if (sharedRefs.length > 0) {
        const [memberships, companyMember] = await Promise.all([
          prisma.projectMember.findMany({ where: { userId: user.id }, select: { projectId: true } }),
          prisma.companyMember.findFirst({ where: { userId: user.id }, select: { userId: true } }),
        ]);
        const accessibleProjects = new Set(memberships.map((m) => m.projectId));
        const taskIds = sharedRefs.filter((r) => r.scope === "task" && r.task_id).map((r) => r.task_id as string);
        const taskProjects = taskIds.length
          ? await prisma.task.findMany({ where: { id: { in: taskIds } }, select: { projectId: true } })
          : [];
        allowed =
          sharedRefs.some((r) => r.scope === "company" && Boolean(companyMember)) ||
          sharedRefs.some((r) => r.scope === "project" && Boolean(r.project_id && accessibleProjects.has(r.project_id))) ||
          taskProjects.some((t) => accessibleProjects.has(t.projectId));
      }
    }

    if (!allowed) return badRequest("Нет доступа к файлу", 403);

    const bytes = await readUploadedBytes(file.storageName);
    if (!bytes) return badRequest("Файл отсутствует на диске", 404);

    const safeMime = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(file.mimeType) ? file.mimeType : "application/octet-stream";
    const forceDownload = new URL(request.url).searchParams.get("download") === "1";
    const dispositionType = !forceDownload && isInlineSafeMime(safeMime) ? "inline" : "attachment";
    const encodedName = encodeURIComponent(file.originalName);

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": safeMime,
        "Content-Length": String(bytes.length),
        "Content-Disposition": `${dispositionType}; filename*=UTF-8''${encodedName}`,
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error, "Не удалось получить файл");
  }
}
