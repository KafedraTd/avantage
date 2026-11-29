import { NextResponse } from "next/server";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { publishProjectEvent } from "@/server/events";
import { serializeColumn, serializeMember, serializeProject, serializeSticker, serializeTask, serializeUser } from "@/server/serializers";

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
        tasks: { include: { stickers: true, assignees: true }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] },
        stickers: { orderBy: { position: "asc" } },
        hiddenStickerFilters: { select: { filterKey: true } },
        stickerAutomations: { select: { groupName: true, requireOnCreate: true, defaultStickerId: true } },
        systemStickerAutomations: { select: { group: true, requireOnCreate: true, defaultValue: true, timeZone: true } },
        members: { include: { user: true }, orderBy: { createdAt: "asc" } },
      },
    });
    if (!project) return badRequest("Проект не найден", 404);

    return NextResponse.json({
      project: serializeProject(project),
      columns: project.columns.map(serializeColumn),
      tasks: project.tasks.map((task) => ({ ...serializeTask(task), sticker_ids: task.stickers.map((item) => item.stickerId) })),
      stickers: project.stickers.map(serializeSticker),
      hiddenStickerFilters: project.hiddenStickerFilters.map((filter) => filter.filterKey),
      stickerAutomations: project.stickerAutomations,
      systemStickerAutomations: project.systemStickerAutomations,
      members: project.members.map(serializeMember),
      profiles: project.members.map((member) => serializeUser(member.user)),
    });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить проект");
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project || project.ownerId !== user.id) return badRequest("Только владелец может удалить проект", 403);
    await prisma.project.delete({ where: { id } });
    publishProjectEvent(id, "project");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить проект");
  }
}
