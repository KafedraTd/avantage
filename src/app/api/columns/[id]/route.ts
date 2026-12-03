import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeColumn } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const updateSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  position: z.number().int().min(0).optional(),
});

async function loadAccessibleColumn(columnId: string, userId: string) {
  const column = await prisma.boardColumn.findUnique({ where: { id: columnId } });
  if (!column) return { column: null, membership: null };
  const membership = await requireMembership(column.projectId, userId);
  return { column, membership };
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { column, membership } = await loadAccessibleColumn(id, user.id);
    if (!column) return badRequest("Колонка не найдена", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректные данные колонки");
    const updated = await prisma.boardColumn.update({ where: { id }, data: parsed.data });
    publishProjectEvent(column.projectId);
    return NextResponse.json({ column: serializeColumn(updated) });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить колонку");
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { column, membership } = await loadAccessibleColumn(id, user.id);
    if (!column) return badRequest("Колонка не найдена", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    await prisma.boardColumn.delete({ where: { id } });
    publishProjectEvent(column.projectId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить колонку");
  }
}
