import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireManagementAccess, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { shortName } from "@/server/names";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ActivityAction = "signin" | "comment" | "task";

const querySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const url = new URL(request.url);
    const parsed = querySchema.safeParse({ from: url.searchParams.get("from"), to: url.searchParams.get("to") });
    if (!parsed.success) return badRequest("Укажите период в формате ГГГГ-ММ-ДД");
    const from = new Date(`${parsed.data.from}T00:00:00Z`);
    const to = new Date(`${parsed.data.to}T23:59:59Z`);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) return badRequest("Некорректный период");
    if (to.getTime() - from.getTime() > 1100 * 86_400_000) return badRequest("Период не должен превышать 3 года");

    const employees = await prisma.hrEmployee.findMany({
      where: { userId: { not: null } },
      select: { id: true, userId: true, fullName: true, lastName: true, firstName: true, position: true, department: true, hrRole: true },
      orderBy: { fullName: "asc" },
    });
    const userIds = employees.map((e) => e.userId).filter((v): v is string => Boolean(v));
    if (!userIds.length) return NextResponse.json({ employees: [], days: [] });

    const [sessions, comments, activities] = await Promise.all([
      prisma.session.findMany({
        where: { userId: { in: userIds }, createdAt: { gte: from, lte: to } },
        select: { userId: true, createdAt: true },
        take: 5000,
      }),
      prisma.comment.findMany({
        where: { userId: { in: userIds }, createdAt: { gte: from, lte: to } },
        select: { userId: true, createdAt: true },
        take: 5000,
      }),
      prisma.$queryRaw<{ actor_id: string; action: string; created_at: Date }[]>`
        SELECT actor_id, action, created_at FROM activity_events
        WHERE actor_id::text = ANY(${userIds})
          AND created_at >= ${from} AND created_at <= ${to}
        LIMIT 5000
      `.catch(() => [] as { actor_id: string; action: string; created_at: Date }[]),
    ]);

    const eventsByUser = new Map<string, { action: ActivityAction; at: string }[]>();
    const push = (userId: string, action: ActivityAction, at: Date) => {
      const list = eventsByUser.get(userId) ?? [];
      list.push({ action, at: at.toISOString() });
      eventsByUser.set(userId, list);
    };
    for (const s of sessions) push(s.userId, "signin", s.createdAt);
    for (const c of comments) push(c.userId, "comment", c.createdAt);
    // A chat message is recorded both as a comment row and as an activity event —
    // count it once: skip the activity copy when the surviving comment exists within 2s,
    // but keep it when the message was deleted so the worktime history is preserved.
    const commentBuckets = new Map<string, Set<number>>();
    for (const c of comments) {
      const key = c.userId;
      if (!commentBuckets.has(key)) commentBuckets.set(key, new Set());
      const bucket = Math.floor(c.createdAt.getTime() / 2000);
      commentBuckets.get(key)!.add(bucket).add(bucket - 1).add(bucket + 1);
    }
    for (const a of activities) {
      if (a.action === "comment") {
        const bucket = Math.floor(a.created_at.getTime() / 2000);
        if (commentBuckets.get(a.actor_id)?.has(bucket)) continue;
        push(a.actor_id, "comment", a.created_at);
      } else {
        push(a.actor_id, "task", a.created_at);
      }
    }

    const truncated = sessions.length >= 5000 || comments.length >= 5000 || activities.length >= 5000;
    return NextResponse.json({
      truncated,
      employees: employees.map((e) => ({
        id: e.id,
        userId: e.userId,
        fullName: shortName(e),
        position: e.position,
        department: e.department,
        hrRole: e.hrRole,
        events: (eventsByUser.get(e.userId as string) ?? []).sort((x, y) => x.at.localeCompare(y.at)),
      })),
    });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить учёт рабочего времени");
  }
}
