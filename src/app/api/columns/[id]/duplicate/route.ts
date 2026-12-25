import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeColumn, serializeTask } from "@/server/serializers";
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
    const source = await prisma.boardColumn.findUnique({ where: { id }, select: { projectId: true } });
    if (!source) return badRequest("Колонка не найдена", 404);
    const { projectId } = source;
    const membership = await requireMembership(projectId, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const copy = await prisma.$transaction(async (tx) => {
      await lockProjectStickers(tx, projectId);
      const column = await tx.boardColumn.findUnique({
        where: { id, projectId },
        include: {
          tasks: {
            where: { projectId },
            include: {
              stickers: { select: { sticker: { select: { id: true, groupName: true } } } },
              assignees: { select: { userId: true } },
            },
            orderBy: { position: "asc" },
          },
        },
      });
      if (!column) return badRequest("Колонка не найдена", 404);
      const rules = await tx.boardStickerAutomation.findMany({ where: { projectId } });
      const context = await loadSystemAutomation(tx, projectId, user.id);
      const prepared: { assigneeIds: string[]; links: { stickerId: string }[]; data: Prisma.TaskUncheckedCreateWithoutColumnInput }[] = [];
      for (const task of column.tasks) {
        const { missing, links } = applyStickerAutomation(task.stickers.map((link) => link.sticker), task.archivedAt ? [] : rules);
        const initial = { assigneeIds: task.assignees.map((assignee) => assignee.userId), priority: task.priority, dueDate: task.dueDate };
        const system = task.archivedAt ? { values: initial, missing: [] } : applySystemAutomation(initial, context);
        const missingGroups = [...missing, ...system.missing];
        if (missingGroups.length) return badRequest(`Перед дублированием укажите в задаче «${task.title}»: ${missingGroups.join(", ")}`);
        const { assigneeIds, ...systemValues } = system.values;
        prepared.push({
          assigneeIds,
          links,
          data: {
            projectId,
            title: task.title,
            description: task.description,
            ...systemValues,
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
            completedAt: task.completedAt,
            archivedAt: task.archivedAt,
            position: task.position,
            createdById: user.id,
          },
        });
      }
      const last = await tx.boardColumn.findFirst({ where: { projectId }, orderBy: { position: "desc" }, select: { position: true } });
      const copiedColumn = await tx.boardColumn.create({
        data: {
          projectId,
          title: `${column.title} (копия)`,
          color: column.color,
          position: (last?.position ?? -1) + 1,
        },
      });
      const tasks = [];
      for (const item of prepared) {
        tasks.push(await tx.task.create({
          data: {
            ...item.data,
            columnId: copiedColumn.id,
            assigneeId: item.assigneeIds[0] ?? null,
            assignees: { createMany: { data: item.assigneeIds.map((userId) => ({ userId })) } },
            stickers: { createMany: { data: item.links } },
          },
          include: { stickers: true, assignees: true },
        }));
      }
      return { ...copiedColumn, tasks };
    });
    if (isResponse(copy)) return copy;
    publishProjectEvent(projectId);
    return NextResponse.json({
      column: serializeColumn(copy),
      tasks: copy.tasks.map((task) => ({ ...serializeTask(task), sticker_ids: task.stickers.map((item) => item.stickerId) })),
    }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось дублировать колонку");
  }
}
