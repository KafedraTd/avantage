import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const schema = z.object({ stickerId: z.string().uuid(), assigned: z.boolean() });

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const task = await prisma.task.findUnique({ where: { id } });
    if (!task) return badRequest("Задача не найдена", 404);
    const membership = await requireMembership(task.projectId, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректные данные стикера");
    const sticker = await prisma.sticker.findFirst({ where: { id: parsed.data.stickerId, projectId: task.projectId } });
    if (!sticker) return badRequest("Стикер не найден в этом проекте", 404);
    if (parsed.data.assigned) {
      await prisma.taskSticker.upsert({
        where: { taskId_stickerId: { taskId: id, stickerId: sticker.id } },
        create: { taskId: id, stickerId: sticker.id },
        update: {},
      });
    } else {
      await prisma.taskSticker.deleteMany({ where: { taskId: id, stickerId: sticker.id } });
    }
    publishProjectEvent(task.projectId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить стикер задачи");
  }
}
