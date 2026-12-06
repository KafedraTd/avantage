export type ChatAttachmentInput = { name: string; type: string; size: number; dataUrl: string };

export function visibleChatText(content: string) {
  return content
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/~~([^~\n]+)~~/g, "$1")
    .replace(/<u>([^\n]+?)<\/u>/g, "$1")
    .replace(/^[-•] /gm, "");
}

export function chatSearchText(content: string, attachments: ChatAttachmentInput[] = []) {
  return [visibleChatText(content), ...attachments.map((attachment) => attachment.name)].filter(Boolean).join("\n");
}

export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export function chatQueryParams(request: Request) {
  const params = new URL(request.url).searchParams;
  return {
    q: visibleChatText((params.get("q") ?? "").trim().slice(0, 200)).trim(),
    filesOnly: params.get("files") === "1",
  };
}

export function chatSearchWhere(q: string, filesOnly: boolean) {
  return {
    ...(filesOnly ? { attachmentCount: { gt: 0 } } : {}),
    ...(q ? { searchText: { contains: escapeLike(q), mode: "insensitive" as const } } : {}),
  };
}

export function chatAroundParam(request: Request) {
  const value = new URL(request.url).searchParams.get("around") ?? "";
  return /^[0-9a-f-]{36}$/i.test(value) ? value : null;
}

export async function commentsAround(baseWhere: Record<string, unknown>, messageId: string, take = 120) {
  const { prisma } = await import("@/server/prisma");
  const target = await prisma.comment.findFirst({ where: { ...baseWhere, id: messageId } as never, select: { createdAt: true } });
  if (!target) return null;
  const half = Math.floor(take / 2);
  const before = await prisma.comment.findMany({ where: { ...baseWhere, createdAt: { lte: target.createdAt } } as never, orderBy: { createdAt: "desc" }, take: take - half });
  const after = await prisma.comment.findMany({ where: { ...baseWhere, createdAt: { gt: target.createdAt } } as never, orderBy: { createdAt: "asc" }, take: half });
  return [...before.reverse(), ...after];
}
