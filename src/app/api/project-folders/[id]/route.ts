import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const renameFolderSchema = z.object({ name: z.string().trim().min(1).max(120) });

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const parsed = renameFolderSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Введите название папки");
    const folder = await prisma.projectFolder.findUnique({ where: { id } });
    if (!folder) return badRequest("Папка не найдена", 404);
    if (folder.ownerId !== user.id) return badRequest("Только создатель может переименовать папку", 403);
    const updated = await prisma.projectFolder.update({ where: { id }, data: { name: parsed.data.name } });
    return NextResponse.json({ folder: { id: updated.id, name: updated.name, owner_id: updated.ownerId, created_at: updated.createdAt.toISOString() } });
  } catch (error) {
    return errorResponse(error, "Не удалось переименовать папку");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const folder = await prisma.projectFolder.findUnique({ where: { id } });
    if (!folder) return badRequest("Папка не найдена", 404);
    if (folder.ownerId !== user.id) return badRequest("Только создатель может удалить папку", 403);
    await prisma.$transaction([
      prisma.project.updateMany({ where: { folderId: id }, data: { folderId: null } }),
      prisma.projectFolder.delete({ where: { id } }),
    ]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить папку");
  }
}
