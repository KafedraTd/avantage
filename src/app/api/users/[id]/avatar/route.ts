import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { readUploadedBytes } from "@/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
};

// Effective avatar resolution:
// - an HR-section photo (uploaded by management) is visible ONLY to Владелец/Руководитель;
// - everyone else (or employees without an HR photo) gets the user's own uploaded avatar.
export async function GET(_request: Request, { params }: Context) {
  try {
    const viewer = await requireUser();
    if (isResponse(viewer)) return viewer;
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success) return badRequest("Некорректный ID", 400);

    const [target, viewerEmployee, viewerMembership] = await Promise.all([
      prisma.user.findUnique({ where: { id }, select: { avatarUrl: true } }),
      prisma.hrEmployee.findFirst({ where: { userId: viewer.id }, select: { position: true } }),
      prisma.companyMember.findFirst({ where: { userId: viewer.id }, select: { role: true } }),
    ]);
    if (!target) return badRequest("Пользователь не найден", 404);

    const viewerPosition = (viewerEmployee?.position ?? "").toLowerCase();
    const privileged = viewerMembership?.role === "owner" || viewerPosition.includes("владелец") || viewerPosition.includes("руководитель");

    const targetEmployee = await prisma.hrEmployee.findFirst({ where: { userId: id }, select: { photoPath: true } });

    let storageName: string | null = null;
    if (targetEmployee?.photoPath && privileged) storageName = targetEmployee.photoPath;
    else if (target.avatarUrl && !target.avatarUrl.startsWith("http")) storageName = target.avatarUrl;
    if (!storageName) return badRequest("Аватар не найден", 404);

    const bytes = await readUploadedBytes(storageName);
    if (!bytes) return badRequest("Аватар отсутствует на диске", 404);

    const ext = storageName.slice(storageName.lastIndexOf(".")).toLowerCase();
    const mime = MIME_BY_EXT[ext] ?? "image/jpeg";
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Length": String(bytes.length),
        "Cache-Control": "private, max-age=60",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error, "Не удалось получить аватар");
  }
}
