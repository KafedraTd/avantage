export type ChatAttachmentInput = { name: string; type: string; size: number; dataUrl: string };

export function visibleChatText(content: string) {
  return content
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/~~([^~\n]+)~~/g, "$1")
    .replace(/(?<!\w)__([^\n]+?)__(?!\w)/g, "$1")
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
