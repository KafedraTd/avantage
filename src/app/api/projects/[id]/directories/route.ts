import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const schema = z.object({
  pinLabelOptions: z.array(z.string().trim().min(1).max(60)).max(50),
});

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    if (!canManageProject(membership.role)) return badRequest("Только управляющий может менять справочники доски", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректный справочник доски");
    const pinLabelOptions = [...new Set(parsed.data.pinLabelOptions.map((item) => item.trim()).filter(Boolean))];
    const project = await prisma.project.update({ where: { id }, data: { pinLabelOptions } });
    publishProjectEvent(id, "project");
    return NextResponse.json({ pinLabelOptions: project.pinLabelOptions });
  } catch (error) {
    return errorResponse(error, "Не удалось сохранить справочники доски");
  }
}
