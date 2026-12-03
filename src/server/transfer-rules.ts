import { z } from "zod";
import { prisma } from "@/server/prisma";

export const transferRuleSchema = z.object({
  name: z.string().trim().min(1).max(120),
  targetProjectId: z.string().uuid(),
  targetColumnId: z.string().uuid(),
  sourceColumnIds: z.array(z.string().uuid()).max(200).default([]),
  removeAssignees: z.boolean().default(false),
  removeAssigneesMode: z.enum(["all", "all_except_actor", "specific"]).default("all"),
  removeAssigneeIds: z.array(z.string().uuid()).max(50).default([]),
  addAssigneeIds: z.array(z.string().uuid()).max(50).default([]),
  removeStickers: z.boolean().default(false),
  removeStickersMode: z.enum(["all", "specific"]).default("all"),
  removeStickerIds: z.array(z.string().uuid()).max(200).default([]),
  addStickerIds: z.array(z.string().uuid()).max(200).default([]),
});
export type TransferRuleInput = z.infer<typeof transferRuleSchema>;

export async function validateTransferRule(sourceProjectId: string, input: TransferRuleInput) {
  const targetColumn = await prisma.boardColumn.findFirst({ where: { id: input.targetColumnId, projectId: input.targetProjectId }, select: { id: true } });
  if (!targetColumn) return "Колонка назначения не найдена";
  if (input.sourceColumnIds.length) {
    const count = await prisma.boardColumn.count({ where: { projectId: sourceProjectId, id: { in: input.sourceColumnIds } } });
    if (count !== new Set(input.sourceColumnIds).size) return "Исходные колонки не найдены на этой доске";
  }
  const assigneeIds = [...new Set([...input.addAssigneeIds, ...(input.removeAssigneesMode === "specific" ? input.removeAssigneeIds : [])])];
  if (assigneeIds.length) {
    const count = await prisma.projectMember.count({ where: { projectId: input.targetProjectId, userId: { in: assigneeIds } } });
    if (count !== assigneeIds.length) return "Исполнители должны быть участниками проекта назначения";
  }
  const stickerIds = [...new Set([...input.addStickerIds, ...(input.removeStickersMode === "specific" ? input.removeStickerIds : [])])];
  if (stickerIds.length) {
    const stickers = await prisma.sticker.findMany({ where: { projectId: input.targetProjectId, id: { in: stickerIds } }, select: { id: true, groupName: true } });
    if (stickers.length !== stickerIds.length) return "Стикеры должны принадлежать проекту назначения";
    const additions = stickers.filter((sticker) => input.addStickerIds.includes(sticker.id));
    if (new Set(additions.map((sticker) => sticker.groupName)).size !== additions.length) return "Можно прикрепить только одно состояние каждой группы";
  }
  return null;
}

export function jsonIds(value: unknown) {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}
