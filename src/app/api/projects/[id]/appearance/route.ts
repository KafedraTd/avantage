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
  return value == null || value.startsWith("data:image/jpeg;base64,") || value.startsWith("https://api.openverse.org/");
}


async function downloadBackground(url: string) {
  if (url.startsWith("data:image/jpeg;base64,")) return url;
  const response = await fetch(url, { redirect: "follow", cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!response.ok || !response.body) throw new Error("Не удалось загрузить выбранный фон");
  const contentType = (response.headers.get("content-type") ?? "").split(";")[0].toLowerCase();
  if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) throw new Error("Выбранный файл не является изображением");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 5_000_000) throw new Error("Изображение слишком большое");
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks);
  if (!bytes.length) throw new Error("Не удалось загрузить выбранный фон");
  return `data:${contentType};base64,${bytes.toString("base64")}`;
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
    const { url: requestedUrl, forAll } = parsed.data;
    if (forAll && !canManageProject(membership.role)) return badRequest("Только управляющий может менять фон для всех пользователей", 403);
    const url = requestedUrl ? await downloadBackground(requestedUrl) : null;
    if (forAll) {
      const currentMembership = await requireMembership(id, user.id);
      if (!currentMembership || !canManageProject(currentMembership.role)) return badRequest("Только управляющий может менять фон для всех пользователей", 403);
      await prisma.$transaction([
        prisma.project.update({ where: { id }, data: { backgroundUrl: url } }),
        prisma.projectBackground.deleteMany({ where: { projectId: id } }),
      ]);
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
