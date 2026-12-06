import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireCompanyMembership, requireMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({
  chatKey: z.string().trim().min(1).max(160),
  scope: z.enum(["company", "personal", "project", "task"]),
  projectId: z.string().uuid().optional(),
  taskId: z.string().uuid().optional(),
});

function keyFor(scope: string, projectId?: string, taskId?: string) {
  if (scope === "company") return "company";
  if (scope === "personal") return "personal";
  if (scope === "project") return `project:${projectId}`;
  return `task:${taskId}`;
}

async function validateTarget(scope: string, userId: string, projectId?: string, taskId?: string) {
  if (scope === "company") return Boolean(await requireCompanyMembership(userId));
  if (scope === "personal") return true;
  if (scope === "project" && projectId) return Boolean(await requireMembership(projectId, userId));
  if (scope === "task" && taskId) {
    const task = await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true } });
    return Boolean(task && await requireMembership(task.projectId, userId));
  }
  return false;
}

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const storedFavorites = await prisma.chatFavorite.findMany({ where: { userId: user.id }, include: { project: { select: { name: true } }, task: { select: { title: true, projectId: true, project: { select: { name: true } } } } }, orderBy: { createdAt: "asc" } });
    const favorites = (await Promise.all(storedFavorites.map(async (favorite) => await validateTarget(favorite.scope, user.id, favorite.projectId ?? undefined, favorite.taskId ?? undefined) ? favorite : null))).filter((favorite) => favorite !== null);
    return NextResponse.json({ favorites: favorites.map((favorite) => ({ chat_key: favorite.chatKey, scope: favorite.scope, project_id: favorite.scope === "task" ? favorite.task?.projectId ?? null : favorite.projectId, task_id: favorite.taskId, project_name: favorite.scope === "task" ? favorite.task?.project?.name ?? null : favorite.project?.name ?? null, task_title: favorite.task?.title ?? null })) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить избранное");
  }
}

export async function POST(request: Request) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректный чат");
    const { scope, projectId, taskId } = parsed.data;
    const chatKey = keyFor(scope, projectId, taskId);
    if (chatKey !== parsed.data.chatKey || !(await validateTarget(scope, user.id, projectId, taskId))) return badRequest("Нет доступа к чату", 403);
    await prisma.chatFavorite.upsert({
      where: { userId_chatKey: { userId: user.id, chatKey } },
      create: { userId: user.id, chatKey, scope, projectId: scope === "task" ? null : projectId, taskId },
      update: {},
    });
    return NextResponse.json({ favorite: { chat_key: chatKey, scope, project_id: projectId ?? null, task_id: taskId ?? null } }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось добавить в избранное");
  }
}

export async function DELETE(request: Request) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректный чат");
    await prisma.chatFavorite.deleteMany({ where: { userId: user.id, chatKey: parsed.data.chatKey } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить из избранного");
  }
}
