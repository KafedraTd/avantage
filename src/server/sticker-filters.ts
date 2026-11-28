import type { Prisma } from "@prisma/client";

export async function clearUnusedStickerFilter(tx: Prisma.TransactionClient, projectId: string, groupName: string) {
  const remaining = await tx.sticker.findFirst({ where: { projectId, groupName }, select: { id: true } });
  if (!remaining) {
    await tx.boardHiddenStickerFilter.deleteMany({ where: { projectId, filterKey: `custom:${groupName}` } });
  }
}
