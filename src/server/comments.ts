import type { Comment } from "@prisma/client";
import { prisma } from "@/server/prisma";
import { requireCompanyMembership, requireMembership } from "@/server/api";
import { visibleChatText } from "@/server/chat";

export type ReactionEntry = { emoji: string; userIds: string[] };

export function normalizeReactions(value: unknown): ReactionEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const entry = item as { emoji?: unknown; userIds?: unknown };
    if (typeof entry.emoji !== "string" || !entry.emoji || !Array.isArray(entry.userIds)) return [];
    return [{ emoji: entry.emoji.slice(0, 16), userIds: [...new Set(entry.userIds.filter((id): id is string => typeof id === "string"))].slice(0, 100) }];
  }).filter((entry) => entry.userIds.length).slice(0, 30);
}

export async function loadAccessibleComment(commentId: string, userId: string): Promise<Comment | null> {
  const comment = await prisma.comment.findUnique({ where: { id: commentId } });
  if (!comment) return null;
  if (comment.scope === "personal") return comment.userId === userId ? comment : null;
  if (comment.scope === "company") return await requireCompanyMembership(userId) ? comment : null;
  if (comment.scope === "project" && comment.projectId) return await requireMembership(comment.projectId, userId) ? comment : null;
  if (comment.scope === "task" && comment.taskId) {
    const task = await prisma.task.findUnique({ where: { id: comment.taskId }, select: { projectId: true } });
    return task && await requireMembership(task.projectId, userId) ? comment : null;
  }
  return null;
}

export async function resolveReplyTo(replyId: string, userId: string, target: { scope: string; projectId?: string; taskId?: string }) {
  const original = await loadAccessibleComment(replyId, userId);
  if (!original) return null;
  const sameChat = target.scope === "personal" ? original.scope === "personal" && original.userId === userId
    : target.scope === "company" ? original.scope === "company"
      : target.scope === "project" ? original.scope === "project" && original.projectId === target.projectId
        : original.scope === "task" && original.taskId === target.taskId;
  if (!sameChat) return null;
  const author = await prisma.user.findUnique({ where: { id: original.userId }, select: { fullName: true, email: true } });
  return {
    id: original.id,
    userId: original.userId,
    author: author?.fullName || author?.email || "Участник",
    content: visibleChatText(original.content).slice(0, 500),
  };
}

export function commentEventProjectId(comment: Comment) {
  return comment.projectId ?? null;
}
