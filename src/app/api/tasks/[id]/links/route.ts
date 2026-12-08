import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { logActivity } from "@/server/activity";
import { escapeLike } from "@/server/chat";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const linkSchema = z.object({
  targetTaskId: z.string().uuid(),
});

const uuidSchema = z.string().uuid();

export async function GET(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) return badRequest("Некорректный ID задачи", 400);

    const task = await prisma.task.findUnique({ where: { id }, select: { id: true, projectId: true } });
    if (!task) return badRequest("Задача не найдена", 404);
    const membership = await requireMembership(task.projectId, user.id);
    if (!membership) return badRequest("Нет доступа к задаче", 403);

    const memberships = await prisma.projectMember.findMany({ where: { userId: user.id }, select: { projectId: true } });
    const accessibleProjectIds = memberships.map((item) => item.projectId);
    const accessibleSet = new Set(accessibleProjectIds);

    const rows = await prisma.taskLink.findMany({
      where: { OR: [{ sourceTaskId: id }, { targetTaskId: id }] },
      include: {
        sourceTask: { select: { id: true, title: true, projectId: true, completedAt: true, archivedAt: true, project: { select: { name: true, color: true } }, column: { select: { title: true } } } },
        targetTask: { select: { id: true, title: true, projectId: true, completedAt: true, archivedAt: true, project: { select: { name: true, color: true } }, column: { select: { title: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });

    const seen = new Set<string>();
    const links = rows
      .map((row) => (row.sourceTaskId === id ? row.targetTask : row.sourceTask))
      .filter((linked) => {
        if (!accessibleSet.has(linked.projectId) || seen.has(linked.id)) return false;
        seen.add(linked.id);
        return true;
      })
      .map((linked) => ({
        id: linked.id,
        title: linked.title,
        project_id: linked.projectId,
        project_name: linked.project.name,
        project_color: linked.project.color,
        column_title: linked.column.title,
        completed_at: linked.completedAt?.toISOString() ?? null,
        archived_at: linked.archivedAt?.toISOString() ?? null,
      }));

    const url = new URL(request.url);
    const query = url.searchParams.get("q");
    if (query === null) {
      return NextResponse.json({ links });
    }

    const trimmed = query.trim();
    const excludeIds = [id, ...Array.from(seen)];
    const candidateRows = await prisma.task.findMany({
      where: {
        projectId: { in: accessibleProjectIds },
        id: { notIn: excludeIds },
        archivedAt: null,
        ...(trimmed ? { title: { contains: escapeLike(trimmed), mode: "insensitive" } } : {}),
      },
      select: {
        id: true,
        title: true,
        projectId: true,
        project: { select: { name: true, color: true } },
        column: { select: { title: true } },
      },
      orderBy: [{ updatedAt: "desc" }],
      take: 25,
    });

    const candidates = candidateRows.map((item) => ({
      id: item.id,
      title: item.title,
      project_id: item.projectId,
      project_name: item.project.name,
      project_color: item.project.color,
      column_title: item.column.title,
    }));

    return NextResponse.json({ links, candidates });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить ссылки на задачи");
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) return badRequest("Некорректный ID задачи", 400);

    const parsed = linkSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Укажите корректную задачу для ссылки");
    const { targetTaskId } = parsed.data;
    if (targetTaskId === id) return badRequest("Нельзя связать задачу с самой собой");

    const [source, target] = await Promise.all([
      prisma.task.findUnique({ where: { id }, select: { id: true, title: true, projectId: true } }),
      prisma.task.findUnique({ where: { id: targetTaskId }, select: { id: true, title: true, projectId: true } }),
    ]);
    if (!source || !target) return badRequest("Задача не найдена", 404);

    const [sourceMember, targetMember] = await Promise.all([
      requireMembership(source.projectId, user.id),
      requireMembership(target.projectId, user.id),
    ]);
    if (!sourceMember || !targetMember) return badRequest("Нет доступа к одной из задач", 403);

    const existing = await prisma.taskLink.findFirst({
      where: {
        OR: [
          { sourceTaskId: id, targetTaskId },
          { sourceTaskId: targetTaskId, targetTaskId: id },
        ],
      },
    });
    if (!existing) {
      await prisma.taskLink.create({ data: { sourceTaskId: id, targetTaskId } });
      const actorName = (user as { fullName?: string | null }).fullName ?? "";
      const linkLabel = target.projectId === source.projectId ? `добавил ссылку на задачу «${target.title}»` : "добавил ссылку на задачу из другого проекта";
      await logActivity(`task:${id}`, { id: user.id, name: actorName }, "link", linkLabel);
      publishProjectEvent(source.projectId);
      if (target.projectId !== source.projectId) publishProjectEvent(target.projectId);
    }

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось добавить ссылку на задачу");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) return badRequest("Некорректный ID задачи", 400);

    const parsed = linkSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Укажите задачу для удаления ссылки");
    const { targetTaskId } = parsed.data;

    const source = await prisma.task.findUnique({ where: { id }, select: { id: true, projectId: true } });
    if (!source) return badRequest("Задача не найдена", 404);
    const sourceMember = await requireMembership(source.projectId, user.id);
    if (!sourceMember) return badRequest("Нет доступа к задаче", 403);

    const target = await prisma.task.findUnique({ where: { id: targetTaskId }, select: { id: true, title: true, projectId: true } });
    const targetMember = target ? await requireMembership(target.projectId, user.id) : null;
    if (target && !targetMember) return badRequest("Нет доступа к связанной задаче", 403);
    const deleted = await prisma.taskLink.deleteMany({
      where: {
        OR: [
          { sourceTaskId: id, targetTaskId },
          { sourceTaskId: targetTaskId, targetTaskId: id },
        ],
      },
    });
    if (deleted.count > 0) {
      const actorName = (user as { fullName?: string | null }).fullName ?? "";
      const unlinkLabel = target && target.projectId === source.projectId ? `удалил ссылку на задачу «${target.title}»` : "удалил ссылку на задачу из другого проекта";
      await logActivity(`task:${id}`, { id: user.id, name: actorName }, "unlink", unlinkLabel);
      publishProjectEvent(source.projectId);
      if (target && target.projectId !== source.projectId) publishProjectEvent(target.projectId);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить ссылку");
  }
}
