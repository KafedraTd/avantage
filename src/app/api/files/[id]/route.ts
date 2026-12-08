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

    if (file.projectId) {
      const membership = await requireMembership(file.projectId, user.id);
      if (!membership) return badRequest("Нет доступа к файлу", 403);
    } else if (file.scope === "company") {
      const companyMember = await prisma.companyMember.findFirst({ where: { userId: user.id } });
      if (!companyMember) return badRequest("Нет доступа к файлу", 403);
    } else if (file.uploadedById !== user.id) {
      return badRequest("Нет доступа к файлу", 403);
    }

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
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    return errorResponse(error, "Не удалось получить файл");
  }
}
