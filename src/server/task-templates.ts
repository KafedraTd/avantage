import { prisma } from "@/server/prisma";

export async function validateTemplateFields(projectId: string, input: { responsibleId?: string | null; assigneeIds?: string[]; stickerIds?: string[] }) {
  const assigneeIds = [...new Set(input.assigneeIds ?? [])];
  if (assigneeIds.length) {
    const count = await prisma.projectMember.count({ where: { projectId, userId: { in: assigneeIds } } });
    if (count !== assigneeIds.length) return "Исполнитель должен быть участником проекта";
  }
  if (input.responsibleId) {
    const member = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId: input.responsibleId } } });
    if (!member) return "Ответственный должен быть участником проекта";
  }
  const stickerIds = [...new Set(input.stickerIds ?? [])];
  if (stickerIds.length) {
    const stickers = await prisma.sticker.findMany({ where: { projectId, id: { in: stickerIds } }, select: { id: true, groupName: true } });
    if (stickers.length !== stickerIds.length) return "Состояния не найдены на этой доске";
    if (new Set(stickers.map((sticker) => sticker.groupName)).size !== stickers.length) return "Можно указать только одно состояние каждой группы";
  }
  return null;
}

