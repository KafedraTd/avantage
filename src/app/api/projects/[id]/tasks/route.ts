import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeTask } from "@/server/serializers";
import { applyStickerAutomation, lockProjectStickers } from "@/server/sticker-filters";
import { deadlineSchema, deadlineWriteData } from "@/server/deadlines";
import { applySystemAutomation, loadSystemAutomation, prioritySchema } from "@/server/system-stickers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({
  title: z.string().trim().min(1).max(300),
  columnId: z.string().uuid(),
  stickerIds: z.array(z.uuid()).max(200).default([]),
  assigneeId: z.uuid().optional(),
  assigneeIds: z.array(z.uuid()).max(50).optional(),
  priority: prioritySchema.optional(),
  deadline: deadlineSchema.optional(),
});

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id: projectId } = await params;
    const membership = await requireMembership(projectId, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest(parsed.error.issues.some((issue) => issue.path[0] === "deadline") ? "Проверьте даты, время и интервал напоминания" : "Некорректные данные новой задачи");

    const { title, columnId, stickerIds } = parsed.data;
    const task = await prisma.$transaction(async (tx) => {
      await lockProjectStickers(tx, projectId);
      const column = await tx.boardColumn.findFirst({ where: { id: columnId, projectId }, select: { id: true } });
      if (!column) return badRequest("Колонка не найдена", 404);
      const chosen = await tx.sticker.findMany({
        where: { id: { in: stickerIds }, projectId },
        select: { id: true, groupName: true },
      });
      if (chosen.length !== stickerIds.length) return badRequest("Состояния не найдены на этой доске или указаны повторно");
      if (new Set(chosen.map((sticker) => sticker.groupName)).size !== chosen.length) return badRequest("Можно указать только одно состояние каждой группы");
      const rules = await tx.boardStickerAutomation.findMany({ where: { projectId } });
      const { missing, links } = applyStickerAutomation(chosen, rules);
      const { assigneeId, assigneeIds, priority, deadline } = parsed.data;
      const requestedAssignees = [...new Set(assigneeIds ?? (assigneeId ? [assigneeId] : []))];
      const context = await loadSystemAutomation(tx, projectId, user.id, requestedAssignees);
      if (requestedAssignees.some((assignee) => !context.memberIds.has(assignee))) return badRequest("Исполнитель должен быть участником проекта");
      const deadlineData = deadline ? deadlineWriteData(deadline) : undefined;
      const system = applySystemAutomation({ assigneeIds: requestedAssignees, priority: priority ?? null, dueDate: deadlineData?.dueDate ?? null }, context);
      const missingGroups = [...missing, ...system.missing];
      if (missingGroups.length) return badRequest(`Выберите состояние: ${missingGroups.join(", ")}`);
      const position = await tx.task.count({ where: { columnId } });
      const { assigneeIds: taskAssigneeIds, ...systemValues } = system.values;
      return tx.task.create({
        data: {
          projectId,
          columnId,
          title,
          position,
          createdById: user.id,
          ...deadlineData,
          ...systemValues,
          assigneeId: taskAssigneeIds[0] ?? null,
          assignees: { createMany: { data: taskAssigneeIds.map((userId) => ({ userId })) } },
          stickers: { createMany: { data: links } },
        },
        include: { stickers: true, assignees: true },
      });
    });
    if (isResponse(task)) return task;
    publishProjectEvent(projectId);
    return NextResponse.json({ task: { ...serializeTask(task), sticker_ids: task.stickers.map((sticker) => sticker.stickerId) } }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать задачу");
  }
}
