import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, isResponse, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  chatKey: z.string().trim().regex(/^(company|personal|project:[0-9a-fA-F-]{36}|task:[0-9a-fA-F-]{36})$/),
  // mark everything read, or move the read cursor back so `beforeCreatedAt` and everything after becomes unread
  beforeCreatedAt: z.string().datetime().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Некорректные параметры" }, { status: 400 });
    const lastReadAt = parsed.data.beforeCreatedAt
      ? new Date(new Date(parsed.data.beforeCreatedAt).getTime() - 1)
      : new Date();
    await prisma.chatReadState.upsert({
      where: { chatKey_userId: { chatKey: parsed.data.chatKey, userId: user.id } },
      create: { chatKey: parsed.data.chatKey, userId: user.id, lastReadAt },
      update: { lastReadAt },
    });
    return NextResponse.json({ ok: true, lastReadAt: lastReadAt.toISOString() });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить состояние прочтения");
  }
}
