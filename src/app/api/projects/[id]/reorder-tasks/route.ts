import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const schema = z.object({ columnId: z.string().uuid(), taskIds: z.array(z.string().uuid()).max(1000) });

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректный порядок задач");
    const column = await prisma.boardColumn.findFirst({ where: { id: parsed.data.columnId, projectId: id } });
    if (!column) return badRequest("Колонка не найдена", 404);
    await prisma.$transaction(parsed.data.taskIds.map((taskId, index) =>
      prisma.task.updateMany({ where: { id: taskId, projectId: id }, data: { columnId: column.id, position: index } })
    ));
    publishProjectEvent(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось изменить порядок задач");
  }
}
