import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { logActivity } from "@/server/activity";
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
  description: z.string().trim().max(10000).optional(),
  columnId: z.string().uuid(),
  stickerIds: z.array(z.uuid()).max(200).default([]),
  assigneeId: z.uuid().optional(),
  assigneeIds: z.array(z.uuid()).max(50).optional(),
  priority: prioritySchema.optional(),
  responsibleId: z.uuid().nullable().optional(),
  templateId: z.uuid().optional(),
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

    const { title, columnId, stickerIds: explicitStickerIds } = parsed.data;
    const task = await prisma.$transaction(async (tx) => {
      await lockProjectStickers(tx, projectId);
      const column = await tx.boardColumn.findFirst({ where: { id: columnId, projectId }, select: { id: true } });
      if (!column) return badRequest("Колонка не найдена", 404);
      const template = parsed.data.templateId ? await tx.taskTemplate.findFirst({ where: { id: parsed.data.templateId, projectId } }) : null;
      if (parsed.data.templateId && !template) return badRequest("Шаблон задачи не найден", 404);
      const explicitChosen = await tx.sticker.findMany({
        where: { id: { in: explicitStickerIds }, projectId },
        select: { id: true, groupName: true },
      });
      if (explicitChosen.length !== explicitStickerIds.length) return badRequest("Состояния не найдены на этой доске или указаны повторно");
      if (new Set(explicitChosen.map((sticker) => sticker.groupName)).size !== explicitChosen.length) return badRequest("Можно указать только одно состояние каждой группы");
      const templateStickerIds = template && Array.isArray(template.stickerIds) ? template.stickerIds.filter((id): id is string => typeof id === "string") : [];
      const templateChosen = templateStickerIds.length ? await tx.sticker.findMany({
        where: { id: { in: templateStickerIds }, projectId },
        select: { id: true, groupName: true },
      }) : [];
      const chosenByGroup = new Map(templateChosen.map((sticker) => [sticker.groupName, sticker]));
      for (const sticker of explicitChosen) chosenByGroup.set(sticker.groupName, sticker);
      const chosen = [...chosenByGroup.values()];
      const rules = await tx.boardStickerAutomation.findMany({ where: { projectId } });
      const { missing, links } = applyStickerAutomation(chosen, rules);
      const { assigneeId, assigneeIds, priority, deadline, description, responsibleId } = parsed.data;
      const templateAssigneeIds = template && Array.isArray(template.assigneeIds) ? template.assigneeIds.filter((id): id is string => typeof id === "string") : [];
      const explicitAssigneeIds = assigneeIds ?? (assigneeId ? [assigneeId] : []);
      const responsibleCandidates = [template?.responsibleId, responsibleId].filter((id): id is string => Boolean(id));
      const context = await loadSystemAutomation(tx, projectId, user.id, [...templateAssigneeIds, ...explicitAssigneeIds, ...responsibleCandidates]);
      if (explicitAssigneeIds.some((assignee) => !context.memberIds.has(assignee))) return badRequest("Исполнитель должен быть участником проекта");
      const requestedAssignees = [...new Set([...templateAssigneeIds.filter((assignee) => context.memberIds.has(assignee)), ...explicitAssigneeIds])];
      const templateResponsibleId = template?.responsibleId && context.memberIds.has(template.responsibleId) ? template.responsibleId : null;
      const effectiveResponsibleId = responsibleId !== undefined ? responsibleId : templateResponsibleId;
      if (responsibleId && !context.memberIds.has(responsibleId)) return badRequest("Ответственный должен быть участником проекта");
      const effectivePriority = priority ?? template?.priority ?? null;
      const deadlineData = deadline ? deadlineWriteData(deadline) : undefined;
      const system = applySystemAutomation({ assigneeIds: requestedAssignees, priority: effectivePriority, dueDate: deadlineData?.dueDate ?? null }, context);
      const missingGroups = [...missing, ...system.missing];
      if (missingGroups.length) return badRequest(`Выберите состояние: ${missingGroups.join(", ")}`);
      const position = await tx.task.count({ where: { columnId } });
      const { assigneeIds: taskAssigneeIds, ...systemValues } = system.values;
      return tx.task.create({
        data: {
          projectId,
          columnId,
          title,
          description: description ?? template?.description ?? null,
          responsibleId: effectiveResponsibleId,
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
    const createdColumn = await prisma.boardColumn.findUnique({ where: { id: task.columnId }, select: { title: true } });
    await prisma.taskColumnMove.create({
      data: { taskId: task.id, columnId: task.columnId, columnTitle: createdColumn?.title ?? "", enteredAt: task.createdAt },
    }).catch(() => null);
    await logActivity(`task:${task.id}`, { id: user.id, name: (user as { fullName?: string | null }).fullName ?? "" }, "create", `создал задачу «${task.title}»`);
    await logActivity(`project:${projectId}`, { id: user.id, name: (user as { fullName?: string | null }).fullName ?? "" }, "create", `создал задачу «${task.title}»`);
    return NextResponse.json({ task: { ...serializeTask(task), sticker_ids: task.stickers.map((sticker) => sticker.stickerId) } }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать задачу");
  }
}
