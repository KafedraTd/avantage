import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const customListSchema = z.object({
  id: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(80),
  items: z.array(z.string().trim().min(1).max(120)).max(200),
});

const schema = z.object({
  pinLabelOptions: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
  customLists: z.array(customListSchema).max(30).optional(),
});

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    if (!canManageProject(membership.role)) return badRequest("Только управляющий может менять перечни доски", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректный перечень доски");
    const data: { pinLabelOptions?: string[]; customLists?: Prisma.InputJsonValue } = {};
    if (parsed.data.pinLabelOptions !== undefined) {
      data.pinLabelOptions = [...new Set(parsed.data.pinLabelOptions.map((item) => item.trim()).filter(Boolean))];
    }
    if (parsed.data.customLists !== undefined) {
      data.customLists = parsed.data.customLists.map((list) => ({
        id: list.id,
        name: list.name,
        items: [...new Set(list.items.map((item) => item.trim()).filter(Boolean))],
      }));
    }
    const project = await prisma.project.update({ where: { id }, data });
    publishProjectEvent(id, "project");
    return NextResponse.json({ pinLabelOptions: project.pinLabelOptions, customLists: project.customLists });
  } catch (error) {
    return errorResponse(error, "Не удалось сохранить перечни доски");
  }
}
