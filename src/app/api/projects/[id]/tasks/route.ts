import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeTask } from "@/server/serializers";
import { lockProjectStickers } from "@/server/sticker-filters";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({
  title: z.string().trim().min(1).max(300),
  columnId: z.string().uuid(),
  stickerIds: z.array(z.uuid()).max(200).default([]),
});

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id: projectId } = await params;
    const membership = await requireMembership(projectId, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Введите название задачи");

    const { title, columnId, stickerIds } = parsed.data;
    const task = await prisma.$transaction(async (tx) => {
      await lockProjectStickers(tx, projectId);
      const column = await tx.boardColumn.findFirst({ where: { id: columnId, projectId }, select: { id: true } });
      if (!column) return badRequest("Колонка не найдена", 404);
      const chosen = await tx.sticker.findMany({
        where: { id: { in: stickerIds }, projectId },
        select: { id: true, groupName: true },
      });
      if (chosen.length !== stickerIds.length) return badRequest("Состояния не найдены на этой доске или указаны повторно");
      const states = new Map(chosen.map((sticker) => [sticker.groupName, sticker.id]));
      if (states.size !== chosen.length) return badRequest("Можно указать только одно состояние каждой группы");
      const rules = await tx.boardStickerAutomation.findMany({ where: { projectId } });
      const missing: string[] = [];
      for (const rule of rules) {
        if (states.has(rule.groupName)) continue;
        if (rule.defaultStickerId) states.set(rule.groupName, rule.defaultStickerId);
        else if (rule.requireOnCreate) missing.push(rule.groupName);
      }
      if (missing.length) return badRequest(`Выберите состояние: ${missing.join(", ")}`);
      const position = await tx.task.count({ where: { columnId } });
      return tx.task.create({
        data: {
          projectId,
          columnId,
          title,
          position,
          createdById: user.id,
          stickers: { createMany: { data: Array.from(states.values(), (stickerId) => ({ stickerId })) } },
        },
        include: { stickers: true },
      });
    });
    if (isResponse(task)) return task;
    publishProjectEvent(projectId);
    return NextResponse.json({ task: { ...serializeTask(task), sticker_ids: task.stickers.map((sticker) => sticker.stickerId) } }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать задачу");
  }
}
