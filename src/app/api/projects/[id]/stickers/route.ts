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
  name: z.string().trim().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#7b869e"),
  icon: z.enum(stickerIconNames).nullable().optional(),
  groupName: z.string().trim().min(1).max(80).default("Общие"),
  inheritIcon: z.boolean().default(false),
});

export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const stickers = await prisma.sticker.findMany({ where: { projectId: id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
    return NextResponse.json({ stickers: stickers.map(serializeSticker) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить стикеры");
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    if (membership.role === "member") return badRequest("Создавать стикеры может только владелец или управляющий", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректные данные стикера");
    if (isDeadlineGroupName(parsed.data.groupName)) return badRequest("«Дедлайн» — системный стикер. Выберите дату или период на карточке задачи.");
    const sticker = await prisma.$transaction(async (tx) => {
      const { name, color, icon, groupName, inheritIcon } = parsed.data;
      await lockProjectStickers(tx, id);
      await clearUnusedStickerGroupSettings(tx, id, groupName);
      const position = await tx.sticker.count({ where: { projectId: id } });
      const previous = inheritIcon && icon === undefined ? await tx.sticker.findFirst({
        where: { projectId: id, groupName },
        orderBy: [{ createdAt: "desc" }, { position: "desc" }, { id: "desc" }],
        select: { icon: true },
      }) : null;
      return tx.sticker.create({ data: { projectId: id, name, color, icon: icon === undefined ? previous?.icon : icon, groupName, position } });
    });
    publishProjectEvent(id);
    return NextResponse.json({ sticker: serializeSticker(sticker) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать стикер");
  }
}
