import { NextResponse } from "next/server";
import { z } from "zod";
import { systemFilterNames } from "@/lib/sticker-filters";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  filterKey: z.string().max(87),
  visible: z.boolean(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!canManageProject(membership?.role)) return badRequest("Нет доступа к настройкам доски", 403);

    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректные настройки фильтра");
    const { filterKey, visible } = parsed.data;
    const filter = { projectId: id, filterKey };

    if (visible) {
      await prisma.boardHiddenStickerFilter.deleteMany({ where: filter });
    } else {
      const exists = Object.hasOwn(systemFilterNames, filterKey) || (
        filterKey.startsWith("custom:") && await prisma.sticker.findFirst({
          where: { projectId: id, groupName: filterKey.slice(7) },
          select: { id: true },
        })
      );
      if (!exists) return badRequest("Группа стикеров не найдена", 404);
      await prisma.boardHiddenStickerFilter.createMany({ data: [filter], skipDuplicates: true });
    }
    publishProjectEvent(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось сохранить настройки фильтра");
  }
}
