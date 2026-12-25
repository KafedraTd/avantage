import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { completionAutomation } from "@/server/board-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const schema = z.object({
  taskId: z.string().uuid(),
  columnId: z.string().uuid(),
  beforeTaskId: z.string().uuid().nullable().optional(),
});

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректный порядок задач");
    const input = parsed.data;

    const [task, column] = await Promise.all([
      prisma.task.findFirst({ where: { id: input.taskId, projectId: id } }),
      prisma.boardColumn.findFirst({ where: { id: input.columnId, projectId: id } }),
    ]);
    if (!task) return badRequest("Задача не найдена", 404);
    if (!column) return badRequest("Колонка не найдена", 404);

    const reordered = await prisma.$transaction(async (tx) => {
      const stillInProject = await tx.task.findFirst({ where: { id: task.id, projectId: id }, select: { id: true } });
      if (!stillInProject) return false;
      const [project, projectColumns] = await Promise.all([
        tx.project.findUnique({ where: { id }, select: { moveCompletedEnabled: true, moveCompletedColumnId: true, completeOnMoveEnabled: true, completeOnMoveColumnIds: true, archiveCompleted: true } }),
        tx.boardColumn.findMany({ where: { projectId: id }, select: { id: true } }),
      ]);
      const automated = project ? completionAutomation(project, new Set(projectColumns.map((item) => item.id)), Boolean(task.completedAt), { columnId: task.columnId === column.id ? undefined : column.id }) : {};
      const effectiveColumnId = automated.columnId ?? column.id;
      const currentTargetTasks = await tx.task.findMany({
        where: { projectId: id, columnId: effectiveColumnId, id: { not: task.id } },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        select: { id: true },
      });
      const orderedIds = currentTargetTasks.map((item) => item.id);
      let insertAt = orderedIds.length;
      if (input.beforeTaskId && input.beforeTaskId !== task.id) {
        const beforeIndex = orderedIds.indexOf(input.beforeTaskId);
        if (beforeIndex >= 0) insertAt = beforeIndex;
      }
      orderedIds.splice(insertAt, 0, task.id);
      await Promise.all(orderedIds.map((taskId, index) =>
        tx.task.updateMany({ where: { id: taskId, projectId: id }, data: { columnId: effectiveColumnId, position: index, ...(taskId === task.id && effectiveColumnId !== task.columnId ? { columnEnteredAt: new Date() } : {}), ...(taskId === task.id ? automated : {}) } })
      ));
      if (effectiveColumnId !== task.columnId) {
        const target = effectiveColumnId === column.id ? column : await tx.boardColumn.findUnique({ where: { id: effectiveColumnId }, select: { title: true } });
        await tx.taskColumnMove.create({
          data: { taskId: task.id, columnId: effectiveColumnId, columnTitle: target?.title ?? "" },
        }).catch(() => null);
      }
      return true;
    });
    if (!reordered) return badRequest("Задача была перемещена в другой проект. Обновите страницу.", 409);
    publishProjectEvent(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось изменить порядок задач");
  }
}
