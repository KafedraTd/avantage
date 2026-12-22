import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { logActivity } from "@/server/activity";
import { prisma } from "@/server/prisma";
import { canUseProjectFolder } from "@/server/project-folders";
import { publishProjectEvent } from "@/server/events";
import { serializeColumn, serializeMember, serializeProject, serializeSticker, serializeTask, serializeTaskTemplate, serializeTransferRule, serializeUser } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);

    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        columns: { orderBy: { position: "asc" } },
        tasks: { include: { stickers: true, assignees: true, _count: { select: { comments: true } } }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] },
        stickers: { orderBy: { position: "asc" } },
        hiddenStickerFilters: { select: { filterKey: true } },
        stickerAutomations: { select: { groupName: true, requireOnCreate: true, defaultStickerId: true } },
        systemStickerAutomations: { select: { group: true, requireOnCreate: true, defaultValue: true, timeZone: true } },
        taskTemplates: { orderBy: [{ position: "asc" }, { createdAt: "asc" }] },
        transferRules: { orderBy: [{ position: "asc" }, { createdAt: "asc" }] },
        members: { include: { user: true }, orderBy: { createdAt: "asc" } },
      },
    });
    if (!project) return badRequest("Проект не найден", 404);
    const personalBackground = await prisma.projectBackground.findUnique({ where: { projectId_userId: { projectId: id, userId: user.id } }, select: { url: true } });
    const targetProjectIds = [...new Set(project.transferRules.map((rule) => rule.targetProjectId))];
    const targetMemberships = new Set((await prisma.projectMember.findMany({ where: { userId: user.id, projectId: { in: targetProjectIds } }, select: { projectId: true } })).map((member) => member.projectId));

    return NextResponse.json({
      project: { ...serializeProject(project), background_url: personalBackground ? personalBackground.url : project.backgroundUrl },
      columns: project.columns.map(serializeColumn),
      tasks: project.tasks.map((task) => ({ ...serializeTask(task), sticker_ids: task.stickers.map((item) => item.stickerId), comments_count: task._count.comments })),
      stickers: project.stickers.map(serializeSticker),
      hiddenStickerFilters: project.hiddenStickerFilters.map((filter) => filter.filterKey),
      stickerAutomations: project.stickerAutomations,
      systemStickerAutomations: project.systemStickerAutomations,
      templates: project.taskTemplates.map(serializeTaskTemplate),
      transferRules: project.transferRules.map((rule) => ({ ...serializeTransferRule(rule), can_execute: rule.targetProjectId === rule.projectId || targetMemberships.has(rule.targetProjectId) })),
      members: project.members.map(serializeMember),
      profiles: project.members.map((member) => serializeUser(member.user)),
    });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить проект");
  }
}



async function canRestructureProject(userId: string, project: { ownerId: string }) {
  if (project.ownerId === userId) return true;
  const hr = await prisma.hrEmployee.findUnique({ where: { userId }, select: { position: true } });
  return hr?.position === "Руководитель";
}

const updateProjectSchema = z.object({
  folderId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(255).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    const parsed = updateProjectSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректная папка");
    const data: { folderId?: string | null; name?: string; color?: string } = {};
    if (parsed.data.folderId !== undefined) {
      if (parsed.data.folderId === null) {
        const projectRow = await prisma.project.findUnique({ where: { id }, select: { ownerId: true } });
        if (!projectRow) return badRequest("Проект не найден", 404);
        if (!(await canRestructureProject(user.id, projectRow))) return badRequest("Разгруппировать проект может только владелец или руководитель", 403);
      } else if (!canManageProject(membership.role)) return badRequest("Только управляющий может перемещать проект", 403);
      if (parsed.data.folderId) {
        const folder = await canUseProjectFolder(parsed.data.folderId, user.id);
        if (!folder) return badRequest("Папка не найдена", 404);
      }
      data.folderId = parsed.data.folderId;
    }
    if (parsed.data.name !== undefined || parsed.data.color !== undefined) {
      if (!canManageProject(membership.role)) return badRequest("Название и цвет проекта может менять только владелец или управляющий", 403);
      if (parsed.data.name !== undefined) data.name = parsed.data.name;
      if (parsed.data.color !== undefined) data.color = parsed.data.color;
    }
    if (!Object.keys(data).length) return badRequest("Нечего обновлять");
    const project = await prisma.project.update({ where: { id }, data });
    publishProjectEvent(id, "project");
    return NextResponse.json({ project: serializeProject(project) });
  } catch (error) {
    return errorResponse(error, "Не удалось переместить проект");
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project || !(await canRestructureProject(user.id, project))) return badRequest("Удалить проект может только владелец или руководитель", 403);
    await prisma.project.delete({ where: { id } });
    const actorName = (user as { fullName?: string | null }).fullName ?? "";
    await logActivity("company", { id: user.id, name: actorName }, "project_delete", "удалил проект");
    publishProjectEvent(id, "project");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить проект");
  }
}
