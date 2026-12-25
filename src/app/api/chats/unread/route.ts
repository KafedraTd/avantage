import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, isResponse, requireCompanyMembership, requireMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const keyPattern = /^(company|personal|project:[0-9a-fA-F-]{36}|task:[0-9a-fA-F-]{36})$/;
const schema = z.object({ keys: z.array(z.string().trim().regex(keyPattern)).max(150) });

async function unreadWhere(chatKey: string, userId: string) {
  const base = { userId: { not: userId } } as const;
  if (chatKey === "company") {
    if (!(await requireCompanyMembership(userId))) return null;
    return { scope: "company", ...base };
  }
  if (chatKey === "personal") return { scope: "personal", userId } as never;
  const [scope, id] = chatKey.split(":");
  if (scope === "project") {
    if (!(await requireMembership(id, userId))) return null;
    return { scope: "project", projectId: id, ...base };
  }
  if (scope === "task") {
    const task = await prisma.task.findUnique({ where: { id }, select: { projectId: true } });
    if (!task || !(await requireMembership(task.projectId, userId))) return null;
    return { scope: "task", taskId: id, ...base };
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Некорректный список чатов" }, { status: 400 });
    const keys = Array.from(new Set(parsed.data.keys));
    const states = await prisma.chatReadState.findMany({ where: { userId: user.id, chatKey: { in: keys } } });
    const stateByKey = new Map(states.map((state) => [state.chatKey, state.lastReadAt]));
    const entries = await Promise.all(keys.map(async (chatKey) => {
      if (chatKey === "personal") return [chatKey, { unread: 0, lastReadAt: null }] as const;
      const where = await unreadWhere(chatKey, user.id).catch(() => null);
      if (!where) return null;
      const lastRead = stateByKey.get(chatKey) ?? null;
      const unread = await prisma.comment.count({ where: { ...(where as object), ...(lastRead ? { createdAt: { gt: lastRead } } : {}) } });
      return [chatKey, { unread, lastReadAt: lastRead ? lastRead.toISOString() : null }] as const;
    }));
    return NextResponse.json({ unread: Object.fromEntries(entries.filter((entry) => entry !== null)) });
  } catch (error) {
    return errorResponse(error, "Не удалось посчитать непрочитанные");
  }
}
