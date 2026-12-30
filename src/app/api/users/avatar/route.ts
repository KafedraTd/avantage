import { NextResponse } from "next/server";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { deleteUploadedBytes, saveUploadedBytes } from "@/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AVATAR_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);

export async function POST(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;

    const formData = await request.formData();
    const entry = formData.get("file");
    if (!(entry instanceof File)) return badRequest("Файл не передан");
    const mime = (entry.type || "").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_MIMES.has(mime)) return badRequest("Аватар должен быть изображением (JPEG, PNG, WebP)");
    if (entry.size === 0 || entry.size > MAX_AVATAR_BYTES) return badRequest("Аватар должен быть до 8 МБ");

    const bytes = Buffer.from(await entry.arrayBuffer());
    const originalName = entry.name || `avatar.${mime.split("/")[1]}`;
    const previous = (await prisma.user.findUnique({ where: { id: user.id }, select: { avatarUrl: true } }))?.avatarUrl;
    const storageName = await saveUploadedBytes(originalName, bytes);
    await prisma.user.update({ where: { id: user.id }, data: { avatarUrl: storageName } });
    if (previous && !previous.startsWith("http") && previous !== storageName) await deleteUploadedBytes(previous);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить аватар");
  }
}
