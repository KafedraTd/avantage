import { NextResponse } from "next/server";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeColumn, serializeTask } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const column = await prisma.boardColumn.findUnique({ where: { id }, include: { tasks: { include: { stickers: true }, orderBy: { position: "asc" } } } });
    if (!column) return badRequest("Колонка не найдена", 404);
    const membership = await requireMembership(column.projectId, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const last = await prisma.boardColumn.findFirst({ where: { projectId: column.projectId }, orderBy: { position: "desc" }, select: { position: true } });
    const position = (last?.position ?? -1) + 1;
    const copy = await prisma.boardColumn.create({ data: { projectId: column.projectId, title: `${column.title} (копия)`, color: column.color, position } });
    const copiedTasks = [];
    for (const task of column.tasks) {
      copiedTasks.push(await prisma.task.create({
        data: {
          projectId: task.projectId,
          columnId: copy.id,
          title: task.title,
          description: task.description,
          priority: task.priority,
          dueDate: task.dueDate,
          dueStartDate: task.dueStartDate,
          assigneeId: task.assigneeId,
          responsibleId: task.responsibleId,
          color: task.color,
          coverUrl: task.coverUrl,
          completedAt: task.completedAt,
          archivedAt: task.archivedAt,
          position: task.position,
          createdById: user.id,
          stickers: { create: task.stickers.map((item) => ({ stickerId: item.stickerId })) },
        },
        include: { stickers: true },
      }));
    }
    publishProjectEvent(column.projectId);
    return NextResponse.json({
      column: serializeColumn(copy),
      tasks: copiedTasks.map((task) => ({ ...serializeTask(task), sticker_ids: task.stickers.map((item) => item.stickerId) })),
    }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось дублировать колонку");
  }
}
