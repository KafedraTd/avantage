import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeGeneralSettings } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const schema = z.object({
  moveCompletedEnabled: z.boolean().optional(),
  moveCompletedColumnId: z.string().uuid().nullable().optional(),
  completeOnMoveEnabled: z.boolean().optional(),
  completeOnMoveColumnIds: z.array(z.string().uuid()).max(100).optional(),
  archiveCompleted: z.boolean().optional(),
  showColumnTaskCount: z.boolean().optional(),
  showCommentCount: z.boolean().optional(),
  showTaskId: z.boolean().optional(),
});

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    if (!canManageProject(membership.role)) return badRequest("Только управляющий может менять настройки доски", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректные настройки доски");
    const input = parsed.data;
    const columnIds = [...new Set([
      ...(input.moveCompletedColumnId ? [input.moveCompletedColumnId] : []),
      ...(input.completeOnMoveColumnIds ?? []),
    ])];
    if (columnIds.length) {
      const count = await prisma.boardColumn.count({ where: { projectId: id, id: { in: columnIds } } });
      if (count !== columnIds.length) return badRequest("Колонка не найдена в этом проекте", 404);
    }
    const project = await prisma.project.update({
      where: { id },
      data: {
        ...(input.moveCompletedEnabled !== undefined ? { moveCompletedEnabled: input.moveCompletedEnabled } : {}),
        ...(input.moveCompletedColumnId !== undefined ? { moveCompletedColumnId: input.moveCompletedColumnId } : {}),
        ...(input.completeOnMoveEnabled !== undefined ? { completeOnMoveEnabled: input.completeOnMoveEnabled } : {}),
        ...(input.completeOnMoveColumnIds !== undefined ? { completeOnMoveColumnIds: [...new Set(input.completeOnMoveColumnIds)] } : {}),
        ...(input.archiveCompleted !== undefined ? { archiveCompleted: input.archiveCompleted } : {}),
        ...(input.showColumnTaskCount !== undefined ? { showColumnTaskCount: input.showColumnTaskCount } : {}),
        ...(input.showCommentCount !== undefined ? { showCommentCount: input.showCommentCount } : {}),
        ...(input.showTaskId !== undefined ? { showTaskId: input.showTaskId } : {}),
      },
    });
    publishProjectEvent(id, "project");
    return NextResponse.json({ generalSettings: serializeGeneralSettings(project) });
  } catch (error) {
    return errorResponse(error, "Не удалось сохранить настройки доски");
  }
}
