import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { lockProjectStickers } from "@/server/sticker-filters";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

const schema = z.object({
  groupName: z.string().trim().min(1).max(80),
  requireOnCreate: z.boolean(),
  defaultStickerId: z.uuid().nullable(),
});

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id: projectId } = await params;
    const membership = await requireMembership(projectId, user.id);
    if (!membership || !canManageProject(membership.role)) {
      return badRequest("Настроить автоматизацию может только владелец или управляющий", 403);
    }
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректные настройки автоматизации");
    const rule = parsed.data;
    const { groupName, requireOnCreate, defaultStickerId } = rule;
    const result = await prisma.$transaction(async (tx) => {
      await lockProjectStickers(tx, projectId);
      const valid = await tx.sticker.findFirst({
        where: { projectId, groupName, id: defaultStickerId ?? undefined },
        select: { id: true },
      });
      if (!valid) return badRequest("Состояние или группа на этой доске не найдены", 404);
      const where = { projectId, groupName };
      if (!requireOnCreate && !defaultStickerId) {
        await tx.boardStickerAutomation.deleteMany({ where });
      } else {
        await tx.boardStickerAutomation.upsert({
          where: { projectId_groupName: where },
          create: { ...where, requireOnCreate, defaultStickerId },
          update: { requireOnCreate, defaultStickerId },
        });
      }
      return rule;
    });
    if (isResponse(result)) return result;
    publishProjectEvent(projectId);
    return NextResponse.json({ automation: result });
  } catch (error) {
    return errorResponse(error, "Не удалось сохранить автоматизацию");
  }
}
