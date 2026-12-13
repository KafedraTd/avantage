import type { BoardStickerAutomation, Prisma } from "@prisma/client";

type StickerState = { id: string; groupName: string };

export function applyStickerAutomation(chosen: StickerState[], rules: BoardStickerAutomation[]) {
  const states = new Map(chosen.map((sticker) => [sticker.groupName, sticker.id]));
  const missing: string[] = [];
  for (const rule of rules) {
    if (states.has(rule.groupName)) continue;
    if (rule.defaultStickerId) states.set(rule.groupName, rule.defaultStickerId);
    else if (rule.requireOnCreate) missing.push(rule.groupName);
  }
  return { missing, links: Array.from(states.values(), (stickerId) => ({ stickerId })) };
}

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
