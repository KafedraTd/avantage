import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeTask } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const updateSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().trim().max(10000).nullable().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  columnId: z.string().uuid().optional(),
  position: z.number().int().min(0).optional(),
});

async function loadAccessibleTask(taskId: string, userId: string) {
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) return { task: null, membership: null };
  const membership = await requireMembership(task.projectId, userId);
  return { task, membership };
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { task, membership } = await loadAccessibleTask(id, user.id);
    if (!task) return badRequest("Задача не найдена", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);

    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректные данные задачи");
    const input = parsed.data;

    if (input.columnId) {
      const column = await prisma.boardColumn.findFirst({ where: { id: input.columnId, projectId: task.projectId } });
      if (!column) return badRequest("Колонка не найдена в этом проекте", 404);
    }
    if (input.assigneeId) {
      const assigneeMembership = await prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId: task.projectId, userId: input.assigneeId } },
      });
      if (!assigneeMembership) return badRequest("Исполнитель должен быть участником проекта", 400);
    }

    const data: {
      title?: string;
      description?: string | null;
      priority?: "low" | "medium" | "high" | "urgent";
      dueDate?: Date | null;
      assigneeId?: string | null;
      columnId?: string;
      position?: number;
    } = {};
    if (input.title !== undefined) data.title = input.title;
    if (input.description !== undefined) data.description = input.description || null;
    if (input.priority !== undefined) data.priority = input.priority;
    if (input.dueDate !== undefined) data.dueDate = input.dueDate ? new Date(`${input.dueDate}T00:00:00.000Z`) : null;
    if (input.assigneeId !== undefined) data.assigneeId = input.assigneeId;
    if (input.columnId !== undefined) data.columnId = input.columnId;
    if (input.position !== undefined) data.position = input.position;

    const updated = await prisma.task.update({ where: { id }, data });
    publishProjectEvent(task.projectId);
    return NextResponse.json({ task: serializeTask(updated) });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить задачу");
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { task, membership } = await loadAccessibleTask(id, user.id);
    if (!task) return badRequest("Задача не найдена", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    await prisma.task.delete({ where: { id } });
    publishProjectEvent(task.projectId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить задачу");
  }
}
