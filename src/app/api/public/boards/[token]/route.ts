import { NextResponse } from "next/server";
import { errorResponse } from "@/server/api";
import { prisma } from "@/server/prisma";
import { serializeColumn, serializeSticker, serializeTask } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ token: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const { token } = await params;
    const project = await prisma.project.findFirst({
      where: { publicLinkToken: token, publicLinkEnabled: true },
      include: {
        columns: { orderBy: { position: "asc" } },
        stickers: { orderBy: { position: "asc" } },
        members: { include: { user: true } },
      },
    });
    if (!project) return NextResponse.json({ error: "Доска не найдена или доступ отключён" }, { status: 404 });
    const visibleIds = project.publicShowAllColumns ? project.columns.map((column) => column.id) : project.columns.map((column) => column.id).filter((id) => project.publicVisibleColumnIds.includes(id));
    const columns = project.columns.filter((column) => visibleIds.includes(column.id));
    const tasks = await prisma.task.findMany({
      where: { projectId: project.id, columnId: { in: visibleIds }, archivedAt: null },
      include: { stickers: true, assignees: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    const backgroundUrl = project.publicBackgroundMode === "custom" ? project.publicBackgroundUrl : project.publicBackgroundMode === "project" ? project.backgroundUrl : null;
    return NextResponse.json({
      project: { id: project.id, name: project.name, color: project.color },
      settings: {
        theme: project.publicTheme,
        language: project.publicLanguage,
        background_url: backgroundUrl,
      },
      columns: columns.map(serializeColumn),
      tasks: tasks.map((task) => ({ ...serializeTask(task), sticker_ids: task.stickers.map((item) => item.stickerId) })),
      stickers: project.stickers.map(serializeSticker),
      profiles: project.members.map((member) => ({ id: member.user.id, full_name: member.user.fullName, avatar_url: member.user.avatarUrl })),
    });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить открытую доску");
  }
}
