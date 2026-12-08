import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireUser } from "@/server/api";
import { chatSearchText } from "@/server/chat";
import { loadAccessibleComment } from "@/server/comments";
import { publishProjectEvent } from "@/server/events";
import { logActivity } from "@/server/activity";
import { prisma } from "@/server/prisma";
import { serializeComment } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const patchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("edit"), content: z.string().trim().min(1).max(5000) }),
  z.object({ action: z.literal("pin"), label: z.string().trim().min(1).max(60) }),
  z.object({ action: z.literal("unpin") }),
]);

async function publish(commentProjectId: string | null, taskId: string | null) {
  if (commentProjectId) return publishProjectEvent(commentProjectId);
  if (taskId) {
    const task = await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true } });
    if (task) publishProjectEvent(task.projectId);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const existing = await loadAccessibleComment(id, user.id);
    if (!existing) return badRequest("Сообщение не найдено", 404);
    const parsed = patchSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректное действие сообщения");
    if (parsed.data.action === "edit" && existing.userId !== user.id) return badRequest("Можно редактировать только свои сообщения", 403);
    const data = parsed.data.action === "edit"
      ? { content: parsed.data.content, searchText: chatSearchText(parsed.data.content, Array.isArray(existing.attachments) ? existing.attachments as never[] : []), editedAt: new Date() }
      : parsed.data.action === "pin"
        ? { pinnedLabel: parsed.data.label, pinnedAt: new Date() }
        : { pinnedLabel: null, pinnedAt: null };
    const comment = await prisma.comment.update({ where: { id }, data });
    void publish(comment.projectId, comment.taskId);
    try {
      const pinChatKey = comment.scope === "task" && comment.taskId ? `task:${comment.taskId}` : comment.scope === "project" && comment.projectId ? `project:${comment.projectId}` : comment.scope === "company" ? "company" : null;
      const action = (parsed.data as { action?: string }).action;
      if (pinChatKey && (action === "pin" || action === "unpin")) {
        const actorName = (user as { fullName?: string | null }).fullName ?? "";
        await logActivity(pinChatKey, { id: user.id, name: actorName }, action, action === "pin" ? `закрепил сообщение с меткой «${(parsed.data as { label?: string }).label ?? ""}»` : "открепил сообщение");
      }
    } catch { /* журнал не должен ломать действие */ }
    return NextResponse.json({ comment: serializeComment(comment) });
  } catch (error) {
    return errorResponse(error, "Не удалось изменить сообщение");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const existing = await loadAccessibleComment(id, user.id);
    if (!existing) return badRequest("Сообщение не найдено", 404);
    if (existing.userId !== user.id) return badRequest("Можно удалять только свои сообщения", 403);
    await prisma.comment.delete({ where: { id } });
    void publish(existing.projectId, existing.taskId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить сообщение");
  }
}
