import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireUser } from "@/server/api";
import { loadAccessibleComment, normalizeReactions } from "@/server/comments";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeComment } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({ emoji: z.string().trim().min(1).max(16) });

async function publish(projectId: string | null, taskId: string | null) {
  if (projectId) return publishProjectEvent(projectId);
  if (taskId) {
    const task = await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true } });
    if (task) publishProjectEvent(task.projectId);
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const existing = await loadAccessibleComment(id, user.id);
    if (!existing) return badRequest("Сообщение не найдено", 404);
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректная реакция");
    const emoji = parsed.data.emoji;
    const comment = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ reactions: unknown }[]>`select reactions from comments where id = ${id}::uuid for update`;
      const entries = normalizeReactions(rows[0]?.reactions);
      const index = entries.findIndex((entry) => entry.emoji === emoji);
      if (index >= 0 && entries[index].userIds.includes(user.id)) {
        entries[index] = { ...entries[index], userIds: entries[index].userIds.filter((id) => id !== user.id) };
      } else if (index >= 0) {
        entries[index] = { ...entries[index], userIds: [...entries[index].userIds, user.id] };
      } else {
        entries.push({ emoji, userIds: [user.id] });
      }
      const reactions = entries.filter((entry) => entry.userIds.length).slice(0, 30);
      return tx.comment.update({ where: { id }, data: { reactions } });
    });
    void publish(comment.projectId, comment.taskId);
    return NextResponse.json({ comment: serializeComment(comment) });
  } catch (error) {
    return errorResponse(error, "Не удалось изменить реакцию");
  }
}
