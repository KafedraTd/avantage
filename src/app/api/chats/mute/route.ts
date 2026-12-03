import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireCompanyMembership, requireMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ chatKey: z.string().min(1).max(160), muted: z.boolean() });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MUTE_LIMIT = 500;

async function canUseChatKey(chatKey: string, userId: string) {
  if (chatKey === "personal") return true;
  if (chatKey === "company") return Boolean(await requireCompanyMembership(userId));
  const parts = chatKey.split(":");
  if (parts.length !== 2) return false;
  const [kind, id] = parts;
  if (!uuid.test(id)) return false;
  if (kind === "project") return Boolean(await requireMembership(id, userId));
  if (kind !== "task") return false;
  const task = await prisma.task.findUnique({ where: { id }, select: { projectId: true } });
  return Boolean(task && await requireMembership(task.projectId, userId));
}

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const mutes = await prisma.chatMute.findMany({ where: { userId: user.id }, orderBy: { chatKey: "asc" }, take: MUTE_LIMIT });
    return NextResponse.json({ chat_keys: mutes.map((item) => item.chatKey) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить настройки уведомлений");
  }
}

export async function POST(request: Request) {
  try {
    const csrf = rejectCrossSiteRequest(request);
    if (csrf) return csrf;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success || !(await canUseChatKey(parsed.data.chatKey, user.id))) return badRequest("Некорректный или недоступный чат", 403);
    if (parsed.data.muted) {
      const existing = await prisma.chatMute.findUnique({ where: { userId_chatKey: { userId: user.id, chatKey: parsed.data.chatKey } } });
      if (!existing) {
        const count = await prisma.chatMute.count({ where: { userId: user.id } });
        if (count >= MUTE_LIMIT) return badRequest("Слишком много настроек уведомлений", 429);
      }
      await prisma.chatMute.upsert({
        where: { userId_chatKey: { userId: user.id, chatKey: parsed.data.chatKey } },
        create: { userId: user.id, chatKey: parsed.data.chatKey },
        update: {},
      });
    } else {
      await prisma.chatMute.deleteMany({ where: { userId: user.id, chatKey: parsed.data.chatKey } });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось сохранить настройку уведомлений");
  }
}
