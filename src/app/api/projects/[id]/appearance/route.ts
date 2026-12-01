import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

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


function privateIp(address: string) {
  if (isIP(address) === 4) {
    const parts = address.split(".").map(Number);
    return parts[0] === 10 || parts[0] === 127 || parts[0] === 0 || (parts[0] === 169 && parts[1] === 254) || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] === 192 && parts[1] === 168);
  }
  return address === "::1" || address.startsWith("fc") || address.startsWith("fd") || address.startsWith("fe80");
}

async function downloadBackground(url: string) {
  if (url.startsWith("data:image/jpeg;base64,")) return url;
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || (isIP(host) && privateIp(host))) throw new Error("Недопустимый адрес изображения");
  if (!isIP(host)) {
    const addresses = await lookup(host, { verbatim: true }).catch(() => []);
    if (!addresses.length || addresses.some((item) => privateIp(item.address))) throw new Error("Недопустимый адрес изображения");
  }
  const response = await fetch(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error("Не удалось загрузить выбранный фон");
  const contentType = (response.headers.get("content-type") ?? "").split(";")[0].toLowerCase();
  if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) throw new Error("Выбранный файл не является изображением");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 2_000_000) throw new Error("Изображение слишком большое");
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
