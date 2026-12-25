import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const schema = z.object({ onlyCompleted: z.boolean().default(false) });

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const column = await prisma.boardColumn.findUnique({ where: { id } });
    if (!column) return badRequest("Колонка не найдена", 404);
    const membership = await requireMembership(column.projectId, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const parsed = schema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return badRequest("Некорректные данные архивирования");

    const taskIds = await prisma.$transaction(async (tx) => {
      const tasks = await tx.task.findMany({
        where: {
          columnId: column.id,
          archivedAt: null,
          ...(parsed.data.onlyCompleted ? { completedAt: { not: null } } : {}),
        },
        select: { id: true },
      });
      const ids = tasks.map((task) => task.id);
      if (ids.length) {
        await tx.task.updateMany({ where: { id: { in: ids }, columnId: column.id, archivedAt: null }, data: { archivedAt: new Date() } });
      }
      return ids;
    });
    publishProjectEvent(column.projectId);
    return NextResponse.json({ taskIds });
  } catch (error) {
    return errorResponse(error, "Не удалось архивировать задачи");
  }
}
