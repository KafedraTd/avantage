import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const schema = z.object({ stickerId: z.string().uuid(), assigned: z.boolean() });
const taskIdSchema = z.string().uuid();

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    if (!taskIdSchema.safeParse(id).success) return badRequest("Задача не найдена", 404);
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректные данные стикера");
    const task = await prisma.task.findUnique({ where: { id }, select: { projectId: true } });
    if (!task) return badRequest("Задача не найдена", 404);
    const membership = await requireMembership(task.projectId, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const { stickerId, assigned } = parsed.data;
    const { projectId } = task;
    const result = await prisma.$transaction(async (tx) => {
      // Serialize sticker selections and group moves within this project.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${projectId}, 0))`;
      // Serialize selections with cross-project task moves.
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM tasks WHERE id = ${id}::uuid AND project_id = ${projectId}::uuid FOR UPDATE
      `;
      if (!rows.length) return badRequest("Задача была перемещена или удалена", 409);
      const [sticker] = await tx.$queryRaw<{ groupName: string }[]>`
        SELECT group_name AS "groupName" FROM stickers
        WHERE id = ${stickerId}::uuid AND project_id = ${projectId}::uuid FOR SHARE
      `;
      if (!sticker) return badRequest("Стикер не найден в этом проекте", 404);
      if (assigned) {
        await tx.taskSticker.deleteMany({
          where: { taskId: id, stickerId: { not: stickerId }, sticker: { projectId, groupName: sticker.groupName } },
        });
        await tx.taskSticker.createMany({ data: [{ taskId: id, stickerId }], skipDuplicates: true });
      } else {
        await tx.taskSticker.deleteMany({ where: { taskId: id, stickerId } });
      }
      const links = await tx.taskSticker.findMany({ where: { taskId: id }, select: { stickerId: true } });
      return links.map((link) => link.stickerId);
    });
    if (isResponse(result)) return result;
    publishProjectEvent(task.projectId);
    return NextResponse.json({ ok: true, stickerIds: result });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить стикер задачи");
  }
}
