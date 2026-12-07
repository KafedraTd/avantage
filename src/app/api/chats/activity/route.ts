import { NextResponse } from "next/server";
import { badRequest, errorResponse, isResponse, requireUser } from "@/server/api";
import { chatKeyAccess } from "@/server/activity";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const key = new URL(request.url).searchParams.get("key") ?? "";
    if (!key || !(await chatKeyAccess(key, user.id))) return badRequest("Нет доступа к чату", 403);
    const storageKey = key === "personal" ? `personal:${user.id}` : key;
    const events = await prisma.activityEvent.findMany({ where: { chatKey: storageKey }, orderBy: { createdAt: "desc" }, take: 100 });
    const actorIds = Array.from(new Set(events.map((event) => event.actorId).filter((id): id is string => Boolean(id))));
    const existing = actorIds.length ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, fullName: true, avatarUrl: true } }) : [];
    const byId = new Map(existing.map((u) => [u.id, u]));
    return NextResponse.json({ events: events.map((event) => ({ id: event.id, actor: event.actorName, own: event.actorId === user.id, action: event.action, detail: event.detail, actor_deleted: Boolean(event.actorId) && !byId.has(event.actorId as string), actor_avatar: event.actorId ? byId.get(event.actorId as string)?.avatarUrl ?? null : null, actor_id: event.actorId, created_at: event.createdAt.toISOString() })) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить журнал чата");
  }
}
