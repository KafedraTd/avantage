import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const schema = z.object({
  url: z.string().max(1500000).nullable(),
  forAll: z.boolean().default(false),
});

function validBackgroundUrl(value: string | null) {
  return value == null || value.startsWith("data:image/jpeg;base64,") || value.startsWith("https://");
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success || !validBackgroundUrl(parsed.data.url)) return badRequest("Недопустимый фон доски");
    const { url, forAll } = parsed.data;
    if (forAll && !canManageProject(membership.role)) return badRequest("Только управляющий может менять фон для всех пользователей", 403);
    if (forAll) {
      await prisma.$transaction([
        prisma.project.update({ where: { id }, data: { backgroundUrl: url } }),
        prisma.projectBackground.deleteMany({ where: { projectId: id } }),
      ]);
    } else if (url == null) {
      await prisma.projectBackground.deleteMany({ where: { projectId: id, userId: user.id } });
    } else {
      await prisma.projectBackground.upsert({
        where: { projectId_userId: { projectId: id, userId: user.id } },
        update: { url },
        create: { projectId: id, userId: user.id, url },
      });
    }
    publishProjectEvent(id, "project");
    return NextResponse.json({ backgroundUrl: url });
  } catch (error) {
    return errorResponse(error, "Не удалось сохранить фон доски");
  }
}
