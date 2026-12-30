import { prisma } from "@/server/prisma";

type NotifyPayload = {
  actorId?: string | null;
  actorName?: string | null;
  kind: string;
  title: string;
  body?: string;
  href?: string;
};

export async function notifyUsers(recipientIds: string[], payload: NotifyPayload) {
  try {
    const unique = Array.from(new Set(recipientIds)).filter((id) => Boolean(id) && id !== payload.actorId);
    if (!unique.length) return;
    await prisma.notification.createMany({
      data: unique.map((userId) => ({
        userId,
        actorId: payload.actorId ?? null,
        actorName: payload.actorName ?? "",
        kind: payload.kind,
        title: payload.title.slice(0, 240),
        body: (payload.body ?? "").slice(0, 500),
        href: (payload.href ?? "").slice(0, 300),
      })),
    });
  } catch {
    // уведомления не должны ломать основное действие
  }
}
