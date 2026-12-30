import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { chatAroundParam, chatQueryParams, commentsAround, chatSearchText, chatSearchWhere } from "@/server/chat";
import { resolveReplyTo } from "@/server/comments";
import { logActivity } from "@/server/activity";
import { canAttachStoredFiles } from "@/server/file-access";
import { notifyUsers } from "@/server/notifications";
import { prisma } from "@/server/prisma";
import { serializeComment } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const attachmentSchema = z.object({ name: z.string().min(1).max(180), type: z.string().max(120).default("application/octet-stream"), size: z.number().int().nonnegative().max(15_728_640), dataUrl: z.string().refine((value) => /^\/api\/files\/[0-9a-f-]{36}$/i.test(value) || (value.startsWith("data:") && value.length <= 2_800_000)) });
const replySchema = z.object({ id: z.uuid() });
const schema = z.object({ content: z.string().trim().max(5000).default(""), attachments: z.array(attachmentSchema).max(5).default([]), replyTo: replySchema.nullable().optional() }).refine((value) => value.content.trim() || value.attachments.length, { message: "Введите сообщение или приложите файл" });

async function loadAccessibleTask(taskId: string, userId: string) {
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) return { task: null, membership: null };
  const membership = await requireMembership(task.projectId, userId);
  return { task, membership };
}

export async function GET(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { task, membership } = await loadAccessibleTask(id, user.id);
    if (!task) return badRequest("Задача не найдена", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const { q, filesOnly } = chatQueryParams(request);
    const around = chatAroundParam(request);
    const baseWhere = { scope: "task", taskId: id, ...chatSearchWhere(q, filesOnly) };
    const windowed = around && !q && !filesOnly ? await commentsAround(baseWhere, around) : null;
    const comments = windowed ?? await prisma.comment.findMany({ where: baseWhere, orderBy: { createdAt: q || filesOnly ? "desc" : "asc" }, take: q || filesOnly ? 200 : undefined });
    if (q || filesOnly) comments.reverse();
    return NextResponse.json({ comments: comments.map(serializeComment) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить комментарии");
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { task, membership } = await loadAccessibleTask(id, user.id);
    if (!task) return badRequest("Задача не найдена", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Введите сообщение или приложите файл");
    if (!(await canAttachStoredFiles(parsed.data.attachments, user.id))) return badRequest("Нет доступа к прикреплённому файлу", 403);
    const replyTo = parsed.data.replyTo ? await resolveReplyTo(parsed.data.replyTo.id, user.id, { scope: "task", taskId: id }) : undefined;
    if (parsed.data.replyTo && !replyTo) return badRequest("Сообщение для ответа не найдено в этом чате", 404);
    const comment = await prisma.comment.create({ data: { scope: "task", taskId: id, userId: user.id, content: parsed.data.content.trim(), attachments: parsed.data.attachments, attachmentCount: parsed.data.attachments.length, searchText: chatSearchText(parsed.data.content.trim(), parsed.data.attachments), replyTo: replyTo ?? undefined } });
    publishProjectEvent(task.projectId, "comment");
    try {
      const actorName = (user as { fullName?: string | null }).fullName ?? "";
      await logActivity(`task:${id}`, { id: user.id, name: actorName }, "comment", comment.attachmentCount > 0 ? "отправил файл в чат" : "написал сообщение в чат");
      const participants = await prisma.task.findUnique({ where: { id }, select: { title: true, responsibleId: true, assignees: { select: { userId: true } } } });
      if (participants) {
        const recipients = [...participants.assignees.map((item) => item.userId), ...(participants.responsibleId ? [participants.responsibleId] : [])];
        await notifyUsers(recipients, {
          actorId: user.id,
          actorName,
          kind: "comment",
          title: `Новое сообщение в задаче «${participants.title}»`,
          body: comment.attachmentCount > 0 ? "Отправлен файл в чат" : "Новое сообщение в чате задачи",
          href: `/projects/${task.projectId}?task=${id}`,
        });
      }
    } catch { /* журнал и уведомления не должны ломать отправку */ }
    return NextResponse.json({ comment: serializeComment(comment) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось добавить комментарий");
  }
}
