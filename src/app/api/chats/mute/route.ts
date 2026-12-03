import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({ chatKey: z.string().min(1).max(160), muted: z.boolean() });
export async function GET() {
  try { const user = await requireUser(); if (isResponse(user)) return user; const mutes = await prisma.chatMute.findMany({ where: { userId: user.id } }); return NextResponse.json({ chat_keys: mutes.map((item) => item.chatKey) }); } catch (error) { return errorResponse(error, "Не удалось загрузить настройки уведомлений"); }
}
export async function POST(request: Request) {
  try { const csrf = rejectCrossSiteRequest(request); if (csrf) return csrf; const user = await requireUser(); if (isResponse(user)) return user; const parsed = schema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return badRequest("Некорректный чат"); if (parsed.data.muted) await prisma.chatMute.upsert({ where: { userId_chatKey: { userId: user.id, chatKey: parsed.data.chatKey } }, create: { userId: user.id, chatKey: parsed.data.chatKey }, update: {} }); else await prisma.chatMute.deleteMany({ where: { userId: user.id, chatKey: parsed.data.chatKey } }); return NextResponse.json({ ok: true }); } catch (error) { return errorResponse(error, "Не удалось сохранить настройку уведомлений"); }
}
