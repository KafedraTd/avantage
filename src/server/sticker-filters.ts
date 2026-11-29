import type { Prisma } from "@prisma/client";

export async function lockProjectStickers(tx: Prisma.TransactionClient, projectId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${projectId}, 0))`;
}

export async function clearUnusedStickerGroupSettings(tx: Prisma.TransactionClient, projectId: string, groupName: string) {
  const remaining = await tx.sticker.findFirst({ where: { projectId, groupName }, select: { id: true } });
  if (!remaining) {
    await tx.boardHiddenStickerFilter.deleteMany({ where: { projectId, filterKey: `custom:${groupName}` } });
    await tx.boardStickerAutomation.deleteMany({ where: { projectId, groupName } });
  } else {
    await tx.boardStickerAutomation.deleteMany({
      where: { projectId, groupName, requireOnCreate: false, defaultStickerId: null },
    });
  }
}
