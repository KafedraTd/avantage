import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireManagementAccess, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { saveUploadedBytes } from "@/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);

export async function POST(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const formData = await request.formData();
    const employeeId = String(formData.get("employeeId") ?? "");
    if (!z.string().uuid().safeParse(employeeId).success) return badRequest("Некорректный сотрудник");
    const entry = formData.get("file");
    if (!(entry instanceof File)) return badRequest("Файл не передан");
    const mime = (entry.type || "").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_MIMES.has(mime)) return badRequest("Фото должно быть изображением (JPEG, PNG, WebP)");
    if (entry.size === 0 || entry.size > MAX_PHOTO_BYTES) return badRequest("Фото должно быть до 8 МБ");

    const employee = await prisma.hrEmployee.findUnique({ where: { id: employeeId } });
    if (!employee) return badRequest("Сотрудник не найден", 404);

    const bytes = Buffer.from(await entry.arrayBuffer());
    const originalName = entry.name || `photo.${mime.split("/")[1]}`;
    const storageName = await saveUploadedBytes(originalName, bytes);
    await prisma.hrEmployee.update({ where: { id: employeeId }, data: { photoPath: storageName } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить фото");
  }
}
