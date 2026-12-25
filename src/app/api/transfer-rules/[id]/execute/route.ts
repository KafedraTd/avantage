import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireUser } from "@/server/api";
import { completionAutomation } from "@/server/board-settings";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeTask } from "@/server/serializers";
import { jsonIds } from "@/server/transfer-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const schema = z.object({ taskId: z.string().uuid() });

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректная задача");
    const result = await prisma.$transaction(async (tx) => {
      const rule = await tx.taskTransferRule.findUnique({ where: { id } });
      if (!rule) return badRequest("Правило передачи не найдено", 404);
      const membership = await tx.projectMember.findUnique({ where: { projectId_userId: { projectId: rule.projectId, userId: user.id } } });
      if (!membership) return badRequest("Нет доступа к проекту", 403);
      if (rule.targetProjectId !== rule.projectId) {
        const targetMembership = await tx.projectMember.findUnique({ where: { projectId_userId: { projectId: rule.targetProjectId, userId: user.id } } });
        if (!targetMembership) return badRequest("Нет доступа к проекту назначения", 403);
      }
      const [locked] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM tasks WHERE id = ${parsed.data.taskId}::uuid AND project_id = ${rule.projectId}::uuid FOR UPDATE
      `;
      if (!locked) return badRequest("Задача не найдена на исходной доске", 404);
      const task = await tx.task.findUnique({ where: { id: locked.id }, include: { assignees: true, stickers: true } });
      if (!task) return badRequest("Задача не найдена на исходной доске", 404);
      const sourceColumns = jsonIds(rule.sourceColumnIds);
      if (sourceColumns.length && !sourceColumns.includes(task.columnId)) return badRequest("Из этой колонки передача по данному правилу недоступна");
      const targetColumn = await tx.boardColumn.findFirst({ where: { id: rule.targetColumnId, projectId: rule.targetProjectId }, select: { id: true } });
      if (!targetColumn) return badRequest("Колонка назначения не найдена", 404);

      const targetMembers = new Set((await tx.projectMember.findMany({ where: { projectId: rule.targetProjectId }, select: { userId: true } })).map((member) => member.userId));
      let assigneeIds = task.assignees.map((assignee) => assignee.userId).filter((assigneeId) => rule.targetProjectId === rule.projectId || targetMembers.has(assigneeId));
      if (rule.removeAssignees) {
        const removeIds = jsonIds(rule.removeAssigneeIds);
        assigneeIds = assigneeIds.filter((assigneeId) => {
          if (rule.removeAssigneesMode === "all") return false;
          if (rule.removeAssigneesMode === "all_except_actor") return assigneeId === user.id;
          return !removeIds.includes(assigneeId);
        });
      }
      for (const assigneeId of jsonIds(rule.addAssigneeIds)) {
        if (targetMembers.has(assigneeId) && !assigneeIds.includes(assigneeId)) assigneeIds.push(assigneeId);
      }

      const sameProject = rule.targetProjectId === rule.projectId;
      const responsibleId = task.responsibleId && (sameProject || targetMembers.has(task.responsibleId)) ? task.responsibleId : null;
      const currentStickerIds = sameProject ? task.stickers.map((link) => link.stickerId) : [];
      let stickerIds = currentStickerIds;
      if (rule.removeStickers) {
        const removeIds = jsonIds(rule.removeStickerIds);
        stickerIds = stickerIds.filter((stickerId) => rule.removeStickersMode === "all" ? false : !removeIds.includes(stickerId));
      }
      const additions = await tx.sticker.findMany({ where: { projectId: rule.targetProjectId, id: { in: jsonIds(rule.addStickerIds) } }, select: { id: true, groupName: true } });
      const existing = await tx.sticker.findMany({ where: { id: { in: stickerIds } }, select: { id: true, groupName: true } });
      const byGroup = new Map(existing.map((sticker) => [sticker.groupName, sticker.id]));
      for (const sticker of additions) byGroup.set(sticker.groupName, sticker.id);
      stickerIds = [...byGroup.values()];

      const targetProject = await tx.project.findUnique({
        where: { id: rule.targetProjectId },
        select: { moveCompletedEnabled: true, moveCompletedColumnId: true, completeOnMoveEnabled: true, completeOnMoveColumnIds: true, archiveCompleted: true },
      });
      const validTargetColumns = new Set((await tx.boardColumn.findMany({ where: { projectId: rule.targetProjectId }, select: { id: true } })).map((column) => column.id));
      const automated = targetProject ? completionAutomation(targetProject, validTargetColumns, Boolean(task.completedAt), { columnId: rule.targetColumnId !== task.columnId ? rule.targetColumnId : undefined }) : {};
      const finalColumnId = typeof automated.columnId === "string" ? automated.columnId : rule.targetColumnId;
      const position = await tx.task.count({ where: { columnId: finalColumnId } });
      await tx.taskAssignee.deleteMany({ where: { taskId: task.id } });
      await tx.taskSticker.deleteMany({ where: { taskId: task.id } });
      return tx.task.update({
        where: { id: task.id },
        data: {
          projectId: rule.targetProjectId,
          columnId: finalColumnId,
          ...(finalColumnId !== task.columnId ? { columnEnteredAt: new Date() } : {}),
          position,
          responsibleId,
          ...automated,
          assigneeId: assigneeIds[0] ?? null,
          assignees: { createMany: { data: assigneeIds.map((userId) => ({ userId })) } },
          stickers: { createMany: { data: stickerIds.map((stickerId) => ({ stickerId })) } },
        },
        include: { assignees: true, stickers: true },
      });
    });
    if (isResponse(result)) return result;
    const rule = await prisma.taskTransferRule.findUnique({ where: { id }, select: { projectId: true } });
    if (rule) publishProjectEvent(rule.projectId);
    publishProjectEvent(result.projectId);
    return NextResponse.json({ task: { ...serializeTask(result), sticker_ids: result.stickers.map((item) => item.stickerId) } });
  } catch (error) {
    return errorResponse(error, "Не удалось передать задачу");
  }
}
