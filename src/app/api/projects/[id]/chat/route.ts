import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { chatAroundParam, chatQueryParams, commentsAround, chatSearchText, chatSearchWhere } from "@/server/chat";
import { resolveReplyTo } from "@/server/comments";
import { canAttachStoredFiles } from "@/server/file-access";
import { logActivity } from "@/server/activity";
import { prisma } from "@/server/prisma";
import { serializeComment } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const attachmentSchema = z.object({ name: z.string().min(1).max(180), type: z.string().max(120).default("application/octet-stream"), size: z.number().int().nonnegative().max(15_728_640), dataUrl: z.string().refine((value) => /^\/api\/files\/[0-9a-f-]{36}$/i.test(value) || (value.startsWith("data:") && value.length <= 2_800_000)) });
const replySchema = z.object({ id: z.uuid() });
const schema = z.object({ content: z.string().trim().max(5000).default(""), attachments: z.array(attachmentSchema).max(5).default([]), replyTo: replySchema.nullable().optional() }).refine((value) => value.content.trim() || value.attachments.length, { message: "Введите сообщение или приложите файл" });

export async function GET(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    const { q, filesOnly } = chatQueryParams(request);
    const around = chatAroundParam(request);
    const baseWhere = { scope: "project", projectId: id, ...chatSearchWhere(q, filesOnly) };
    const windowed = around && !q && !filesOnly ? await commentsAround(baseWhere, around) : null;
    const comments = windowed ?? (await prisma.comment.findMany({ where: baseWhere, orderBy: { createdAt: "desc" }, take: q || filesOnly ? 200 : 500 })).reverse();
    return NextResponse.json({ comments: comments.map(serializeComment) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить чат проекта");
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Введите сообщение или приложите файл");
    if (!(await canAttachStoredFiles(parsed.data.attachments, user.id))) return badRequest("Нет доступа к прикреплённому файлу", 403);
    const replyTo = parsed.data.replyTo ? await resolveReplyTo(parsed.data.replyTo.id, user.id, { scope: "project", projectId: id }) : undefined;
    if (parsed.data.replyTo && !replyTo) return badRequest("Сообщение для ответа не найдено в этом чате", 404);
    const comment = await prisma.comment.create({ data: { scope: "project", projectId: id, userId: user.id, content: parsed.data.content.trim(), attachments: parsed.data.attachments, attachmentCount: parsed.data.attachments.length, searchText: chatSearchText(parsed.data.content.trim(), parsed.data.attachments), replyTo: replyTo ?? undefined } });
    publishProjectEvent(id, "comment");
    try {
      const actorName = (user as { fullName?: string | null }).fullName ?? "";
      await logActivity(`project:${id}`, { id: user.id, name: actorName }, "comment", comment.attachmentCount > 0 ? "отправил файл в чат" : "написал сообщение в чат");
    } catch { /* журнал не должен ломать отправку */ }
    return NextResponse.json({ comment: serializeComment(comment) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось отправить сообщение");
  }
}
