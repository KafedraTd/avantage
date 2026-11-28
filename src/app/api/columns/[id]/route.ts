import { NextResponse } from "next/server";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const column = await prisma.boardColumn.findUnique({ where: { id } });
    if (!column) return badRequest("Колонка не найдена", 404);
    const membership = await requireMembership(column.projectId, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    await prisma.boardColumn.delete({ where: { id } });
    publishProjectEvent(column.projectId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить колонку");
  }
}
