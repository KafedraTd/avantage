import type { BoardSystemStickerAutomation, Prisma, Priority } from "@prisma/client";
import { z } from "zod";
import { systemFilterNames } from "@/lib/sticker-filters";
import { dateInZone, shiftDate, timeZoneSchema } from "@/server/deadlines";

export const prioritySchema = z.enum(["low", "medium", "high", "urgent"]);
export const systemStickerGroupSchema = z.enum(["assignee", "deadline", "priority"]);
const userId = z.uuid();

export const systemAutomationSchema = z.object({
  group: systemStickerGroupSchema,
  requireOnCreate: z.boolean(),
  defaultValue: z.string().max(100).nullable(),
  timeZone: timeZoneSchema.nullable(),
}).refine(({ group, defaultValue, timeZone }) => {
  if (defaultValue === null) return timeZone === null;
  if (group === "assignee") return timeZone === null && (defaultValue === "creator" || userId.safeParse(defaultValue).success);
  if (group === "priority") return timeZone === null && prioritySchema.safeParse(defaultValue).success;
  return timeZone !== null && /^(?:0|[1-9]\d{0,2})$/.test(defaultValue) && Number(defaultValue) <= 365;
});

type SystemTaskValues = { assigneeIds: string[]; priority: Priority | null; dueDate: Date | null };
type AutomationContext = { rules: BoardSystemStickerAutomation[]; memberIds: Set<string>; creatorId: string; now: Date };

export async function loadSystemAutomation(tx: Prisma.TransactionClient, projectId: string, creatorId: string, explicitAssigneeIds: string[] = []) {
  const rules = await tx.boardSystemStickerAutomation.findMany({ where: { projectId } });
  const assignee = rules.find((rule) => rule.group === "assignee")?.defaultValue;
  const ids = [...explicitAssigneeIds, assignee].flatMap((id) => id && id !== "creator" ? [id] : []);
  const members = ids.length ? await tx.projectMember.findMany({ where: { projectId, userId: { in: ids } }, select: { userId: true } }) : [];
  return { rules, creatorId, now: new Date(), memberIds: new Set(members.map(({ userId }) => userId)) };
}

export function applySystemAutomation(initial: SystemTaskValues, { rules, memberIds, creatorId, now }: AutomationContext) {
  const values = { ...initial };
  const missing: string[] = [];
  for (const { group, defaultValue, timeZone, requireOnCreate } of rules) {
    if (group === "assignee") {
      if (!values.assigneeIds.length && defaultValue) {
        if (defaultValue === "creator") values.assigneeIds = [creatorId];
        else if (memberIds.has(defaultValue)) values.assigneeIds = [defaultValue];
      }
      if (requireOnCreate && !values.assigneeIds.length) missing.push(systemFilterNames[group]);
    } else if (group === "priority") {
      if (!values.priority && defaultValue) values.priority = prioritySchema.parse(defaultValue);
      if (requireOnCreate && !values.priority) missing.push(systemFilterNames[group]);
    } else {
      if (!values.dueDate && defaultValue !== null && timeZone) {
        const day = shiftDate(dateInZone(now, timeZone), Number(defaultValue));
        values.dueDate = new Date(`${day}T00:00:00.000Z`);
      }
      if (requireOnCreate && !values.dueDate) missing.push(systemFilterNames[group]);
    }
  }
  return { values, missing };
}
