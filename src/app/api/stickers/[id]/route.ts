import { NextResponse } from "next/server";
import { z } from "zod";
import { isDeadlineGroupName } from "@/lib/deadlines";
import { stickerIconNames } from "@/lib/sticker-icons";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeSticker } from "@/server/serializers";
import { clearUnusedStickerGroupSettings, lockProjectStickers } from "@/server/sticker-filters";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const schema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.enum(stickerIconNames).nullable().optional(),
  groupName: z.string().trim().min(1).max(80).optional(),
});

async function loadManageableSticker(id: string, userId: string) {
  const sticker = await prisma.sticker.findUnique({ where: { id } });
  if (!sticker) return { sticker: null, membership: null };
  const membership = await requireMembership(sticker.projectId, userId);
  return { sticker, membership };
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { sticker, membership } = await loadManageableSticker(id, user.id);
    if (!sticker) return badRequest("Стикер не найден", 404);
    if (!membership || membership.role === "member") return badRequest("Изменять стикеры может только владелец или управляющий", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректные данные стикера");
    const updated = await prisma.$transaction(async (tx) => {
      // Serialize with task sticker selections before locking any task rows.
      await lockProjectStickers(tx, sticker.projectId);
      const [locked] = await tx.$queryRaw<{ id: string; groupName: string }[]>`
        SELECT id, group_name AS "groupName" FROM stickers WHERE id = ${id}::uuid FOR UPDATE
      `;
      if (!locked) return badRequest("Стикер не найден", 404);
      const groupName = parsed.data.groupName;
      const movingGroup = groupName && groupName !== locked.groupName ? groupName : null;
      if (movingGroup) {
        if (isDeadlineGroupName(movingGroup)) return badRequest("«Дедлайн» — системный стикер. Выберите дату или период на карточке задачи.");
        await clearUnusedStickerGroupSettings(tx, sticker.projectId, movingGroup);
        await tx.boardStickerAutomation.updateMany({
          where: { projectId: sticker.projectId, groupName: locked.groupName, defaultStickerId: id },
          data: { defaultStickerId: null },
        });
      }
      const taskRows = movingGroup ? await tx.$queryRaw<{ id: string }[]>`
        SELECT t.id
        FROM tasks t
        JOIN task_stickers ts ON ts.task_id = t.id
        WHERE t.project_id = ${sticker.projectId}::uuid AND ts.sticker_id = ${id}::uuid
        ORDER BY t.id
        FOR UPDATE OF t
      ` : [];
      const updated = await tx.sticker.update({ where: { id }, data: parsed.data });
      if (movingGroup && taskRows.length) {
        // A task can carry only one state from the target group; the moved state wins.
        await tx.taskSticker.deleteMany({
          where: {
            taskId: { in: taskRows.map((task) => task.id) },
            stickerId: { not: id },
            sticker: { projectId: sticker.projectId, groupName: movingGroup },
          },
        });
      }
      if (movingGroup) await clearUnusedStickerGroupSettings(tx, sticker.projectId, locked.groupName);
      return updated;
    });
    if (isResponse(updated)) return updated;
    publishProjectEvent(sticker.projectId);
    return NextResponse.json({ sticker: serializeSticker(updated) });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить стикер");
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { sticker, membership } = await loadManageableSticker(id, user.id);
    if (!sticker) return badRequest("Стикер не найден", 404);
    if (!membership || membership.role === "member") return badRequest("Удалять стикеры может только владелец или управляющий", 403);
    await prisma.$transaction(async (tx) => {
      await lockProjectStickers(tx, sticker.projectId);
      const deleted = await tx.sticker.delete({ where: { id } });
      await clearUnusedStickerGroupSettings(tx, deleted.projectId, deleted.groupName);
    });
    publishProjectEvent(sticker.projectId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить стикер");
  }
}
