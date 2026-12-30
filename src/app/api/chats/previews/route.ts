import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, isResponse, requireCompanyMembership, requireMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const keyPattern = /^(company|personal|project:[0-9a-fA-F-]{36}|task:[0-9a-fA-F-]{36})$/;
const schema = z.object({ keys: z.array(z.string().trim().regex(keyPattern)).max(100) });
const authorSelect = { select: { fullName: true, email: true } } as const;

async function findLastComment(chatKey: string, userId: string) {
  const base = { orderBy: { createdAt: "desc" as const }, select: { userId: true, content: true, attachmentCount: true, createdAt: true, user: authorSelect } };
  if (chatKey === "company") {
    if (!(await requireCompanyMembership(userId))) return null;
    return prisma.comment.findFirst({ where: { scope: "company" }, ...base });
  }
  if (chatKey === "personal") {
    return prisma.comment.findFirst({ where: { scope: "personal", userId }, ...base });
  }
  const [scope, id] = chatKey.split(":");
  if (scope === "project") {
    if (!(await requireMembership(id, userId))) return null;
    return prisma.comment.findFirst({ where: { scope: "project", projectId: id }, ...base });
  }
  if (scope === "task") {
    const task = await prisma.task.findUnique({ where: { id }, select: { projectId: true } });
    if (!task || !(await requireMembership(task.projectId, userId))) return null;
    return prisma.comment.findFirst({ where: { scope: "task", taskId: id }, ...base });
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
    const entries = await Promise.all(keys.map(async (chatKey) => {
      const comment = await findLastComment(chatKey, user.id).catch(() => null);
      if (!comment) return null;
      return [chatKey, {
        author: comment.user.fullName || comment.user.email,
        own: comment.userId === user.id,
        content: comment.content.slice(0, 500),
        attachmentCount: comment.attachmentCount,
        createdAt: comment.createdAt.toISOString(),
      }] as const;
    }));
    return NextResponse.json({ previews: Object.fromEntries(entries.filter((entry) => entry !== null)) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить превью чатов");
  }
}
