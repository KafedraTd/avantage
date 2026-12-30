import { NextResponse } from "next/server";
import { Prisma, type Task } from "@prisma/client";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { deadlineSchema, deadlineWriteData, isoDate } from "@/server/deadlines";
import { publishProjectEvent } from "@/server/events";
import { logActivity } from "@/server/activity";
import { notifyUsers } from "@/server/notifications";
import { prisma } from "@/server/prisma";
import { serializeTask } from "@/server/serializers";
import { completionAutomation } from "@/server/board-settings";
import { customsOfficeByCode } from "@/lib/customs-offices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
type ReminderSchedule = Pick<Task, "remindAt" | "dueDate" | "dueTime" | "dueTimeZone" | "reminderMinutes">;
const date = isoDate.nullable().optional();
const customsDeclarationSchema = z.object({
  officeCode: z.string().regex(/^\d{8}$/),
  date: z.string().regex(/^\d{6}$/),
  number: z.string().trim().min(1).max(30),
  goodsCount: z.number().int().min(1).max(999),
  conditionalRelease: z.boolean().default(false),
  internal: z.boolean().default(false),
  services: z.array(z.object({ name: z.string().trim().min(1).max(255), cost: z.number().min(0).max(100000000), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() })).max(50).optional(),
}).superRefine((value, ctx) => {
  if (!/^\d{7}$/.test(value.number)) {
    ctx.addIssue({ code: "custom", message: "Номер ДТ — 7 цифр" });
    return;
  }
  if (!/^\d{8}$/.test(value.officeCode) || !/^\d{6}$/.test(value.date)) {
    ctx.addIssue({ code: "custom", message: "Проверьте код таможни и дату" });
    return;
  }
  const day = Number(value.date.slice(0, 2));
  const month = Number(value.date.slice(2, 4));
  const year = 2000 + Number(value.date.slice(4, 6));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (!(date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day && Boolean(customsOfficeByCode(value.officeCode)))) {
    ctx.addIssue({ code: "custom", message: "Некорректные код таможни или дата" });
  }
});

const updateSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().trim().max(10000).nullable().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).nullable().optional(),
  dueDate: date,
  dueStartDate: date,
  deadline: deadlineSchema.optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  assigneeIds: z.array(z.string().uuid()).max(50).optional(),
  responsibleId: z.string().uuid().nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  coverUrl: z.string().max(1500000).nullable().optional().refine((value) => value == null || value.startsWith("data:image/jpeg;base64,"), { message: "Недопустимый формат обложки" }),
  completed: z.boolean().optional(),
  archived: z.boolean().optional(),
  columnId: z.string().uuid().optional(),
  columnTimeHidden: z.boolean().optional(),
  projectId: z.string().uuid().optional(),
  position: z.number().int().min(0).optional(),
  customsDeclaration: customsDeclarationSchema.nullable().optional(),
  customsDeclarations: z.array(customsDeclarationSchema).max(30).optional(),
  roleAssignments: z.array(z.object({ role: z.string().trim().min(1).max(60), userIds: z.array(z.string().uuid()).max(30), dtNumber: z.string().trim().max(60).optional() })).max(100).optional(),
  customsDeclarationsBase: z.array(customsDeclarationSchema).max(30).optional(),
  customerName: z.string().trim().max(255).nullable().optional(),
  contractId: z.string().uuid().nullable().optional(),
}).refine((input) => (!input.deadline || (input.dueDate === undefined && input.dueStartDate === undefined)) &&
  !(input.assigneeId !== undefined && input.assigneeIds !== undefined) &&
  (input.dueStartDate === undefined || (input.dueDate !== undefined && (!input.dueStartDate || Boolean(input.dueDate && input.dueStartDate <= input.dueDate)))),
{ path: ["dueStartDate"], message: "Проверьте даты и исполнителей задачи" });

function withoutDefaultRelease(list: unknown): unknown {
  if (!Array.isArray(list)) return list;
  return list.map((item) => {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const copy = { ...(item as Record<string, unknown>) };
      if (copy.conditionalRelease === false) delete copy.conditionalRelease;
      return copy;
    }
    return item;
  });
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

function sameMembers(left: string[], right: string[]) {
  return left.length === right.length && new Set(left).size === left.length && left.every((id) => right.includes(id));
}

async function loadAccessibleTask(taskId: string, userId: string) {
  const task = await prisma.task.findUnique({ where: { id: taskId }, include: { stickers: true, assignees: true } });
  if (!task) return { task: null, membership: null };
  const membership = await requireMembership(task.projectId, userId);
  return { task, membership };
}

export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { task, membership } = await loadAccessibleTask(id, user.id);
    if (!task) return badRequest("Задача не найдена", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    return NextResponse.json({ task: { ...serializeTask(task), sticker_ids: task.stickers.map((item) => item.stickerId) } });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить задачу");
  }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { task, membership } = await loadAccessibleTask(id, user.id);
    if (!task) return badRequest("Задача не найдена", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);

    const parsed = updateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const deadlineIssue = parsed.error.issues.find((issue) => issue.path[0] === "deadline");
      return badRequest(deadlineIssue ? "Проверьте даты, время и интервал напоминания" : "Некорректные данные задачи");
    }
    const input = parsed.data;
    const requestedAssigneeIds = input.assigneeIds !== undefined
      ? [...new Set(input.assigneeIds)]
      : input.assigneeId !== undefined
        ? (input.assigneeId ? [input.assigneeId] : [])
        : undefined;

    const targetProjectId = input.projectId ?? task.projectId;
    if (input.projectId && input.projectId !== task.projectId) {
      if (!input.columnId) return badRequest("Для перемещения в другой проект выберите колонку", 400);
      const targetMembership = await requireMembership(input.projectId, user.id);
      if (!targetMembership) return badRequest("Нет доступа к целевому проекту", 403);
    }
    if (input.columnId) {
      const column = await prisma.boardColumn.findFirst({ where: { id: input.columnId, projectId: targetProjectId } });
      if (!column) return badRequest("Колонка не найдена в целевом проекте", 404);
    }
    if (requestedAssigneeIds?.length) {
      const count = await prisma.projectMember.count({ where: { projectId: targetProjectId, userId: { in: requestedAssigneeIds } } });
      if (count !== requestedAssigneeIds.length) return badRequest("Исполнитель должен быть участником проекта", 400);
    }
    if (input.responsibleId) {
      const member = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: targetProjectId, userId: input.responsibleId } } });
      if (!member) return badRequest("Ответственный должен быть участником проекта", 400);
    }

    const data: {
      title?: string;
      description?: string | null;
      priority?: "low" | "medium" | "high" | "urgent" | null;
      dueDate?: Date | null;
      dueStartDate?: Date | null;
      dueTime?: string | null;
      dueStartTime?: string | null;
      dueTimeZone?: string | null;
      reminderMinutes?: number | null;
      remindAt?: Date | null;
      reminderDismissed?: boolean;
      reminderRevision?: { increment: number };
      assigneeId?: string | null;
      responsibleId?: string | null;
      color?: string;
      coverUrl?: string | null;
      completedAt?: Date | null;
      archivedAt?: Date | null;
      columnId?: string;
      projectId?: string;
      position?: number;
      customsDeclaration?: Prisma.InputJsonValue | typeof Prisma.JsonNull;
      customerName?: string;
      contractId?: string | null;
      contractNumber?: string;
      contractDate?: string | null;
    } = {};
    if (input.title !== undefined) data.title = input.title;
    if (input.description !== undefined) data.description = input.description || null;
    if (input.priority !== undefined) data.priority = input.priority;
    if (input.deadline || input.dueDate !== undefined) {
      const deadline = deadlineWriteData(input.deadline ?? { end: input.dueDate ?? null, start: input.dueStartDate ?? null });
      Object.assign(data, deadline);
    }
    if (input.responsibleId !== undefined) data.responsibleId = input.responsibleId;
    if (input.color !== undefined) data.color = input.color;
    if (input.coverUrl !== undefined) data.coverUrl = input.coverUrl;
    if (input.completed !== undefined) data.completedAt = input.completed ? new Date() : null;
    if (input.roleAssignments !== undefined) (data as { roleAssignments?: unknown }).roleAssignments = input.roleAssignments;
    if (input.archived !== undefined) data.archivedAt = input.archived ? new Date() : null;
    if (input.archived === false && task.archivedAt && input.columnId === undefined) {
      const archivedMs = Date.now() - task.archivedAt.getTime();
      const base = (task as { columnEnteredAt?: Date | null }).columnEnteredAt;
      if (base) (data as { columnEnteredAt?: Date }).columnEnteredAt = new Date(Math.min(base.getTime() + archivedMs, Date.now()));
    }
    if (input.columnId !== undefined) {
      data.columnId = input.columnId;
      if (input.columnId !== task.columnId) (data as { columnEnteredAt?: Date }).columnEnteredAt = new Date();
    }
    if (input.position !== undefined) data.position = input.position;
    if (input.columnTimeHidden !== undefined) (data as { columnTimeHidden?: boolean }).columnTimeHidden = input.columnTimeHidden;
    if (input.customsDeclaration !== undefined) data.customsDeclaration = input.customsDeclaration ?? Prisma.JsonNull;
    let declarationRenames: { oldDt: string; newDt: string }[] = [];
    if (input.customsDeclarations !== undefined) {
      // editors submit services without dates; carry each date over from the stored declaration
      // by service-name occurrence so saving a declaration does not erase them
      const storedRaw = (task as { customsDeclaration?: unknown }).customsDeclaration;
      const storedList: { officeCode?: string; date?: string; number?: string; services?: { name?: string; date?: string | null }[] }[] =
        !storedRaw ? [] : Array.isArray(storedRaw) ? storedRaw as never[] : [storedRaw as never];
      const merged = input.customsDeclarations.map((decl) => {
        const storedDecl = storedList.find((d) => d.officeCode === decl.officeCode && d.date === decl.date && d.number === decl.number)
          ?? storedList.find((d) => d.number === decl.number);
        if (!storedDecl?.services || !decl.services) return decl;
        const pool = storedDecl.services.map((svc) => ({ name: svc.name ?? "", date: svc.date ?? null }));
        const services = decl.services.map((svc) => {
          if (svc.date) return svc;
          const idx = pool.findIndex((entry) => entry.name === svc.name);
          const date = idx >= 0 ? pool[idx].date : null;
          if (idx >= 0) pool.splice(idx, 1);
          return date ? { ...svc, date } : svc;
        });
        return { ...decl, services };
      });
      data.customsDeclaration = merged.length ? merged : Prisma.JsonNull;
      // detect renamed declarations (conversion of an internal number into a registered one):
      // index-aligned entries whose formatted number changed — their marks and roles must follow
      const fmtDt = (d: { officeCode?: string; date?: string; number?: string }) => `${d.officeCode ?? ""}/${d.date ?? ""}/${d.number ?? ""}`;
      declarationRenames = [];
      for (let i = 0; i < merged.length; i += 1) {
        const before = storedList[i] as { internal?: boolean } | undefined;
        if (!before) continue;
        const oldDt = fmtDt(storedList[i]);
        const newDt = fmtDt(merged[i]);
        if (oldDt !== newDt && before.internal) declarationRenames.push({ oldDt, newDt });
      }
    }
    if (input.contractId !== undefined) {
      if (input.contractId) {
        const contract = await prisma.financeContract.findUnique({ where: { id: input.contractId }, select: { contractNumber: true, contractDate: true } });
        if (!contract) return badRequest("Договор не найден");
        data.contractId = input.contractId;
        data.contractNumber = contract.contractNumber;
        data.contractDate = contract.contractDate;
      } else {
        data.contractId = null;
        data.contractNumber = "";
        data.contractDate = null;
      }
    }
    if (input.customerName !== undefined) {
      data.customerName = input.customerName ?? "";
      // Assigning a customer recolors the whole task card with the counterparty's color
      if (input.customerName) {
        const cp = await prisma.financeCounterparty.findFirst({
          where: { name: { equals: input.customerName, mode: "insensitive" } },
          select: { color: true },
        });
        if (cp?.color && /^#[0-9a-fA-F]{6}$/.test(cp.color)) data.color = cp.color;
      }
    }

    const targetProject = await prisma.project.findUnique({
      where: { id: targetProjectId },
      select: { moveCompletedEnabled: true, moveCompletedColumnId: true, completeOnMoveEnabled: true, completeOnMoveColumnIds: true, archiveCompleted: true },
    });
    const validTargetColumns = new Set((await prisma.boardColumn.findMany({ where: { projectId: targetProjectId }, select: { id: true } })).map((column) => column.id));
    if (targetProject) {
      const automated = completionAutomation(targetProject, validTargetColumns, Boolean(task.completedAt), { completed: input.completed, columnId: input.columnId && input.columnId !== task.columnId ? input.columnId : undefined });
      Object.assign(data, automated);
      if (typeof data.columnId === "string" && data.columnId !== task.columnId) (data as { columnEnteredAt?: Date }).columnEnteredAt = new Date();
    }

    const movingProject = targetProjectId !== task.projectId;
    const updated = await prisma.$transaction(async (tx) => {
      const lockTask = movingProject || data.remindAt !== undefined || requestedAssigneeIds !== undefined || input.customsDeclarationsBase !== undefined;
      const [current] = lockTask ? await tx.$queryRaw<ReminderSchedule[]>`
        SELECT remind_at AS "remindAt", due_date AS "dueDate", due_time AS "dueTime",
          due_time_zone AS "dueTimeZone", reminder_minutes AS "reminderMinutes" FROM tasks
        WHERE id = ${id}::uuid AND project_id = ${task.projectId}::uuid FOR UPDATE
      ` : [];
      if (lockTask && !current) return null;
      if (input.customsDeclarationsBase !== undefined) {
        const [row] = await tx.$queryRaw<{ customsDeclaration: unknown }[]>`
          SELECT customs_declaration AS "customsDeclaration" FROM tasks WHERE id = ${id}::uuid FOR UPDATE
        `;
        const stored = row?.customsDeclaration;
        const storedList = !stored ? [] : Array.isArray(stored) ? stored : [stored];
        const baseJson = canonicalJson(withoutDefaultRelease(input.customsDeclarationsBase));
        const storedJson = canonicalJson(withoutDefaultRelease(storedList));
        if (storedJson !== baseJson && canonicalJson(withoutDefaultRelease(input.customsDeclarations ?? [])) !== storedJson) {
          throw Object.assign(new Error("Номера ДТ были изменены другим участником — обновите доску и повторите"), { statusCode: 409 });
        }
      }
      const currentAssignees = lockTask
        ? (await tx.taskAssignee.findMany({ where: { taskId: id }, select: { userId: true }, orderBy: { createdAt: "asc" } })).map((assignee) => assignee.userId)
        : [];
      const targetMemberIds = movingProject
        ? new Set((await tx.projectMember.findMany({ where: { projectId: targetProjectId }, select: { userId: true } })).map((member) => member.userId))
        : null;
      const finalAssigneeIds = movingProject
        ? (requestedAssigneeIds ?? currentAssignees).filter((assigneeId) => targetMemberIds!.has(assigneeId))
        : requestedAssigneeIds;
      const assigneesChanged = finalAssigneeIds !== undefined && !sameMembers(finalAssigneeIds, currentAssignees);
      if (finalAssigneeIds !== undefined) data.assigneeId = finalAssigneeIds[0] ?? null;

      const scheduleChanged = current && data.remindAt !== undefined && (
        current.remindAt?.getTime() !== data.remindAt?.getTime() ||
        current.dueDate?.getTime() !== data.dueDate?.getTime() ||
        current.dueTime !== data.dueTime ||
        current.dueTimeZone !== data.dueTimeZone ||
        current.reminderMinutes !== data.reminderMinutes
      );
      const resetReminder = { reminderDismissed: false, reminderRevision: { increment: 1 } };
      if ((data.remindAt || current?.remindAt) && scheduleChanged) Object.assign(data, resetReminder);

      const writeData = movingProject ? {
        ...data,
        projectId: targetProjectId,
        responsibleId: input.responsibleId !== undefined ? input.responsibleId : (task.responsibleId && targetMemberIds!.has(task.responsibleId) ? task.responsibleId : null),
      } : data;
      if ((data.remindAt || current?.remindAt) && scheduleChanged) await tx.taskReminderDismissal.deleteMany({ where: { taskId: id } });
      const guarded = await tx.task.updateMany({ where: { id, projectId: task.projectId }, data: writeData });
      if (!guarded.count) return null;
      if (assigneesChanged && finalAssigneeIds) {
        await tx.taskAssignee.deleteMany({ where: { taskId: id } });
        if (finalAssigneeIds.length) await tx.taskAssignee.createMany({ data: finalAssigneeIds.map((userId) => ({ taskId: id, userId })) });
      }
      if (movingProject) await tx.taskSticker.deleteMany({ where: { taskId: id } });
      return tx.task.findUnique({ where: { id }, include: { stickers: true, assignees: true } });
    });
    if (updated && (input.customsDeclarations !== undefined || input.customsDeclaration !== undefined || input.customerName !== undefined)) {
      const { syncTaskToFinance } = await import("@/server/finance-sync");
      await syncTaskToFinance(id).catch(() => null);
    }
    // cascade renamed (converted) DT numbers onto marks and scoped role assignments
    if (updated && declarationRenames.length) {
      for (const { oldDt, newDt } of declarationRenames) {
        await prisma.taskMilestoneMark.updateMany({ where: { taskId: id, dtNumber: oldDt }, data: { dtNumber: newDt } }).catch(() => null);
      }
      const rolesRaw = (updated as { roleAssignments?: unknown }).roleAssignments;
      if (Array.isArray(rolesRaw)) {
        const dtMap = new Map(declarationRenames.map((r) => [r.oldDt, r.newDt]));
        let rolesChanged = false;
        const nextRoles = (rolesRaw as { role: string; userIds: string[]; dtNumber?: string }[]).map((entry) => {
          if (entry.dtNumber && dtMap.has(entry.dtNumber)) {
            rolesChanged = true;
            return { ...entry, dtNumber: dtMap.get(entry.dtNumber) };
          }
          return entry;
        });
        if (rolesChanged) await prisma.task.update({ where: { id }, data: { roleAssignments: nextRoles } }).catch(() => null);
      }
      const { resyncTaskMarks } = await import("@/server/mark-sync");
      await resyncTaskMarks(id).catch(() => null);
    }
    if (!updated) return badRequest("Задача была перемещена другим участником. Обновите страницу.", 409);
    publishProjectEvent(task.projectId);
    if (movingProject) publishProjectEvent(targetProjectId);
    const actorName = (user as { fullName?: string | null }).fullName ?? "";
    if (updated.columnId !== task.columnId) {
      const targetColumn = await prisma.boardColumn.findUnique({ where: { id: updated.columnId }, select: { title: true } });
      await prisma.taskColumnMove.create({
        data: { taskId: id, columnId: updated.columnId, columnTitle: targetColumn?.title ?? "" },
      }).catch(() => null);
      await logActivity(`task:${id}`, { id: user.id, name: actorName }, "move", `перенёс задачу в колонку «${targetColumn?.title ?? "?"}»`);
    }
    if (Boolean(updated.archivedAt) !== Boolean(task.archivedAt)) {
      await logActivity(`task:${id}`, { id: user.id, name: actorName }, updated.archivedAt ? "archive" : "restore", updated.archivedAt ? "отправил задачу в архив" : "восстановил задачу из архива");
    }
    if (input.title && input.title !== task.title) {
      await logActivity(`task:${id}`, { id: user.id, name: actorName }, "rename", `переименовал задачу в «${input.title}»`);
    }
    const projectChatKey = `project:${task.projectId}`;
    if (updated.columnId !== task.columnId && updated.projectId === task.projectId) {
      const targetColumnName = (await prisma.boardColumn.findUnique({ where: { id: updated.columnId }, select: { title: true } }))?.title ?? "?";
      await logActivity(projectChatKey, { id: user.id, name: actorName }, "move", `перенёс задачу «${updated.title}» в колонку «${targetColumnName}»`);
    }
    if (input.priority !== undefined && input.priority !== task.priority) {
      const labels: Record<string, string> = { low: "Низкий", medium: "Средний", high: "Высокий", urgent: "Срочный" };
      const text = input.priority ? `установил приоритет «${labels[input.priority] ?? input.priority}»` : "снял приоритет";
      await logActivity(`task:${id}`, { id: user.id, name: actorName }, "priority", text);
    }
    if (input.responsibleId !== undefined && input.responsibleId !== task.responsibleId) {
      const person = input.responsibleId ? await prisma.user.findUnique({ where: { id: input.responsibleId }, select: { fullName: true } }) : null;
      await logActivity(`task:${id}`, { id: user.id, name: actorName }, "responsible", person ? `назначил ответственным ${person.fullName ?? "участника"}` : "снял ответственного");
      if (input.responsibleId) {
        await notifyUsers([input.responsibleId], {
          actorId: user.id,
          actorName,
          kind: "responsible",
          title: `Вас назначили ответственным за задачу «${updated.title}»`,
          href: `/projects/${updated.projectId}?task=${id}`,
        });
      }
    }
    if (input.deadline !== undefined) {
      await logActivity(`task:${id}`, { id: user.id, name: actorName }, "deadline", input.deadline ? "изменил дедлайн задачи" : "убрал дедлайн задачи");
    }
    if (input.roleAssignments !== undefined) {
      await logActivity(`task:${id}`, { id: user.id, name: actorName }, "roles", "изменил роли и назначения в задаче");
      const prevRoles = Array.isArray(task.roleAssignments) ? (task.roleAssignments as { role: string; userIds: string[] }[]) : [];
      const projectMembers = await prisma.projectMember.findMany({ where: { projectId: updated.projectId }, select: { userId: true } });
      const memberSet = new Set(projectMembers.map((m) => m.userId));
      for (const item of input.roleAssignments) {
        const prev = new Set(prevRoles.find((r) => r.role === item.role)?.userIds ?? []);
        const added = item.userIds.filter((uid) => !prev.has(uid) && memberSet.has(uid));
        if (added.length) {
          await notifyUsers(added, {
            actorId: user.id,
            actorName,
            kind: "role",
            title: `Вам назначена роль «${item.role}» в задаче «${updated.title}»`,
            href: `/projects/${updated.projectId}?task=${id}`,
          });
        }
      }
    }
    if ((input.assigneeIds !== undefined || input.assigneeId !== undefined)) {
      await logActivity(`task:${id}`, { id: user.id, name: actorName }, "assignees", "изменил исполнителей задачи");
      const prevSet = new Set(task.assignees.map((item) => item.userId));
      const addedAssignees = updated.assignees.map((item) => item.userId).filter((uid) => !prevSet.has(uid));
      if (addedAssignees.length) {
        await notifyUsers(addedAssignees, {
          actorId: user.id,
          actorName,
          kind: "assign",
          title: `Вас назначили исполнителем задачи «${updated.title}»`,
          href: `/projects/${updated.projectId}?task=${id}`,
        });
      }
    }
    if (input.completed !== undefined && Boolean(input.completed) !== Boolean(task.completedAt)) {
      await logActivity(`task:${id}`, { id: user.id, name: actorName }, input.completed ? "complete" : "reopen", input.completed ? "отметил задачу выполненной" : "вернул задачу в работу");
    }
    return NextResponse.json({ task: { ...serializeTask(updated), sticker_ids: updated.stickers.map((item) => item.stickerId) } });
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
