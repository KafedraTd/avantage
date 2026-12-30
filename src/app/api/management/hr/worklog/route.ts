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

    const [sessions, comments, activities, commentActivities] = await Promise.all([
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
      prisma.$queryRaw<{ actor_id: string; created_at: Date }[]>`
        SELECT actor_id, created_at FROM activity_events
        WHERE actor_id::text = ANY(${userIds})
          AND created_at >= ${from} AND created_at <= ${to}
          AND action <> 'comment'
        LIMIT 5000
      `.catch(() => [] as { actor_id: string; created_at: Date }[]),
      prisma.$queryRaw<{ actor_id: string; created_at: Date }[]>`
        SELECT actor_id, created_at FROM activity_events
        WHERE actor_id::text = ANY(${userIds})
          AND created_at >= ${from} AND created_at <= ${to}
          AND action = 'comment'
        LIMIT 5000
      `.catch(() => [] as { actor_id: string; created_at: Date }[]),
    ]);

    const eventsByUser = new Map<string, { action: ActivityAction; at: string }[]>();
    const push = (userId: string, action: ActivityAction, at: Date) => {
      const list = eventsByUser.get(userId) ?? [];
      list.push({ action, at: at.toISOString() });
      eventsByUser.set(userId, list);
    };
    for (const s of sessions) push(s.userId, "signin", s.createdAt);
    for (const c of comments) push(c.userId, "comment", c.createdAt);
    for (const a of activities) push(a.actor_id, "task", a.created_at);
    // A chat message is recorded both as a comment row and as an activity event.
    // Greedily match each activity copy to the nearest unmatched surviving comment
    // within 2s: matched pairs count once, unmatched activity copies are deleted
    // messages and stay in the worktime history.
    const survivingByUser = new Map<string, number[]>();
    for (const c of comments) {
      const list = survivingByUser.get(c.userId) ?? [];
      list.push(c.createdAt.getTime());
      survivingByUser.set(c.userId, list);
    }
    for (const list of survivingByUser.values()) list.sort((a, b) => a - b);
    const eventsByUserTs = new Map<string, { idx: number; time: number }[]>();
    commentActivities.forEach((ev, idx) => {
      const list = eventsByUserTs.get(ev.actor_id) ?? [];
      list.push({ idx, time: ev.created_at.getTime() });
      eventsByUserTs.set(ev.actor_id, list);
    });
    const matchedEventIdx = new Set<number>();
    for (const [actorId, evList] of eventsByUserTs) {
      const surviving = survivingByUser.get(actorId) ?? [];
      // optimal greedy matching by ascending distance: closest pairs match first,
      // so a surviving message can never steal the pair of a closer deleted one
      const pairs: { dist: number; evPos: number; comPos: number }[] = [];
      evList.forEach((ev, evPos) => {
        surviving.forEach((comTime, comPos) => {
          const dist = Math.abs(comTime - ev.time);
          if (dist <= 2000) pairs.push({ dist, evPos, comPos });
        });
      });
      pairs.sort((a, b) => a.dist - b.dist);
      const usedEv = new Set<number>();
      const usedCom = new Set<number>();
      for (const pair of pairs) {
        if (usedEv.has(pair.evPos) || usedCom.has(pair.comPos)) continue;
        usedEv.add(pair.evPos);
        usedCom.add(pair.comPos);
        matchedEventIdx.add(evList[pair.evPos].idx);
      }
    }
    for (const [idx, ev] of commentActivities.entries()) {
      if (!matchedEventIdx.has(idx)) push(ev.actor_id, "comment", ev.created_at);
    }

    const truncated = sessions.length >= 5000 || comments.length >= 5000 || activities.length >= 5000 || commentActivities.length >= 5000;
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
