import { NextResponse } from "next/server";
import { z } from "zod";
import { stickerIconNames } from "@/lib/sticker-icons";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeSticker } from "@/server/serializers";
import { clearUnusedStickerFilter } from "@/server/sticker-filters";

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
      const groupName = parsed.data.groupName;
      if (groupName && groupName !== sticker.groupName) await clearUnusedStickerFilter(tx, sticker.projectId, groupName);
      const updated = await tx.sticker.update({ where: { id }, data: parsed.data });
      if (updated.groupName !== sticker.groupName) await clearUnusedStickerFilter(tx, sticker.projectId, sticker.groupName);
      return updated;
    });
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
      const deleted = await tx.sticker.delete({ where: { id } });
      await clearUnusedStickerFilter(tx, deleted.projectId, deleted.groupName);
    });
    publishProjectEvent(sticker.projectId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить стикер");
  }
}
