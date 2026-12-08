import { NextResponse } from "next/server";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeTask } from "@/server/serializers";
import { applyStickerAutomation, lockProjectStickers } from "@/server/sticker-filters";
import { applySystemAutomation, loadSystemAutomation } from "@/server/system-stickers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const source = await prisma.task.findUnique({ where: { id }, select: { projectId: true } });
    if (!source) return badRequest("Задача не найдена", 404);
    const { projectId } = source;
    const membership = await requireMembership(projectId, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const copy = await prisma.$transaction(async (tx) => {
      await lockProjectStickers(tx, projectId);
      const task = await tx.task.findUnique({
        where: { id, projectId },
        include: { stickers: { select: { sticker: { select: { id: true, groupName: true } } } }, assignees: true },
      });
      if (!task) return badRequest("Задача была перемещена или удалена", 409);
      const rules = await tx.boardStickerAutomation.findMany({ where: { projectId } });
      const { missing, links } = applyStickerAutomation(task.stickers.map((link) => link.sticker), rules);
      const system = applySystemAutomation({ assigneeIds: task.assignees.map((assignee) => assignee.userId), priority: task.priority, dueDate: task.dueDate }, await loadSystemAutomation(tx, projectId, user.id));
      const missingGroups = [...missing, ...system.missing];
      if (missingGroups.length) return badRequest(`Перед дублированием укажите в исходной задаче: ${missingGroups.join(", ")}`);
      const position = await tx.task.count({ where: { columnId: task.columnId } });
      const { assigneeIds, ...systemValues } = system.values;
      return tx.task.create({
        data: {
          projectId,
          columnId: task.columnId,
          title: `${task.title} (копия)`,
          description: task.description,
          ...systemValues,
          assigneeId: assigneeIds[0] ?? null,
          assignees: { createMany: { data: assigneeIds.map((userId) => ({ userId })) } },
          dueStartDate: task.dueStartDate,
          dueTime: task.dueTime,
          dueStartTime: task.dueStartTime,
          dueTimeZone: task.dueTimeZone,
          reminderMinutes: task.reminderMinutes,
          remindAt: task.remindAt,
          responsibleId: task.responsibleId,
          color: task.color,
          coverUrl: task.coverUrl,
          customsDeclaration: task.customsDeclaration ?? undefined,
          roleAssignments: task.roleAssignments ?? undefined,
          columnTimeHidden: task.columnTimeHidden,
          position,
          createdById: user.id,
          stickers: { createMany: { data: links } },
        },
        include: { stickers: true, assignees: true },
      });
    });
    if (isResponse(copy)) return copy;
    publishProjectEvent(projectId);
    return NextResponse.json({ task: { ...serializeTask(copy), sticker_ids: copy.stickers.map((item) => item.stickerId) } }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось дублировать задачу");
  }
}
