import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireUser } from "@/server/api";
import { chatKeyAccess } from "@/server/activity";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const putSchema = z.object({ key: z.string().min(1).max(80), description: z.string().max(10000) });

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const key = new URL(request.url).searchParams.get("key") ?? "";
    if (!key || !(await chatKeyAccess(key, user.id))) return badRequest("Нет доступа к чату", 403);
    const storageKey = key === "personal" ? `personal:${user.id}` : key;
    let meta = await prisma.chatMeta.findUnique({ where: { chatKey: storageKey } });
    if (!meta && storageKey !== key) {
      const legacy = await prisma.chatMeta.findUnique({ where: { chatKey: key } });
      if (legacy && legacy.editorId === user.id) meta = legacy;
    }
    return NextResponse.json({ description: meta?.description ?? "" });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить описание чата");
  }
}

export async function PUT(request: Request) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const parsed = putSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректные данные", 400);
    const { key, description } = parsed.data;
    if (!(await chatKeyAccess(key, user.id))) return badRequest("Нет доступа к чату", 403);
    const storageKey = key === "personal" ? `personal:${user.id}` : key;
    await prisma.chatMeta.upsert({ where: { chatKey: storageKey }, create: { chatKey: storageKey, description, editorId: user.id }, update: { description, editorId: user.id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось сохранить описание чата");
  }
}
