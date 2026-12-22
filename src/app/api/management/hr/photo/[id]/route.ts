import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireManagementAccess, requireUser } from "@/server/api";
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

export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success) return badRequest("Некорректный ID", 400);

    const employee = await prisma.hrEmployee.findUnique({ where: { id }, select: { photoPath: true } });
    if (!employee?.photoPath) return badRequest("Фото не найдено", 404);

    const bytes = await readUploadedBytes(employee.photoPath);
    if (!bytes) return badRequest("Фото отсутствует на диске", 404);

    const ext = employee.photoPath.slice(employee.photoPath.lastIndexOf(".")).toLowerCase();
    const mime = MIME_BY_EXT[ext] ?? "image/jpeg";

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Length": String(bytes.length),
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error, "Не удалось получить фото");
  }
}
