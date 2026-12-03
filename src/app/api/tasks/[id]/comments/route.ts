import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeComment } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({ content: z.string().trim().min(1).max(5000) });

async function loadAccessibleTask(taskId: string, userId: string) {
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) return { task: null, membership: null };
  const membership = await requireMembership(task.projectId, userId);
  return { task, membership };
}

export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { task, membership } = await loadAccessibleTask(id, user.id);
    if (!task) return badRequest("Задача не найдена", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const comments = await prisma.comment.findMany({ where: { scope: "task", taskId: id }, orderBy: { createdAt: "asc" } });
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
    if (!parsed.success) return badRequest("Введите текст комментария");
    const comment = await prisma.comment.create({ data: { scope: "task", taskId: id, userId: user.id, content: parsed.data.content } });
    publishProjectEvent(task.projectId, "comment");
    return NextResponse.json({ comment: serializeComment(comment) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось добавить комментарий");
  }
}
