import { NextResponse } from "next/server";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeTask } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const task = await prisma.task.findUnique({ where: { id }, include: { stickers: true } });
    if (!task) return badRequest("Задача не найдена", 404);
    const membership = await requireMembership(task.projectId, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const position = await prisma.task.count({ where: { columnId: task.columnId } });
    const copy = await prisma.task.create({
      data: {
        projectId: task.projectId,
        columnId: task.columnId,
        title: `${task.title} (копия)`,
        description: task.description,
        priority: task.priority,
        dueDate: task.dueDate,
        dueStartDate: task.dueStartDate,
        assigneeId: task.assigneeId,
        responsibleId: task.responsibleId,
        color: task.color,
        coverUrl: task.coverUrl,
        position,
        createdById: user.id,
        stickers: { create: task.stickers.map((item) => ({ stickerId: item.stickerId })) },
      },
      include: { stickers: true },
    });
    publishProjectEvent(task.projectId);
    return NextResponse.json({ task: { ...serializeTask(copy), sticker_ids: copy.stickers.map((item) => item.stickerId) } }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось дублировать задачу");
  }
}
