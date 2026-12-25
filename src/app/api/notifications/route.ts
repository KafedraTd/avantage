import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchSchema = z.object({
  id: z.string().uuid().optional(),
  all: z.boolean().optional(),
}).refine((value) => Boolean(value.id) || value.all === true, { message: "Укажите id или all" });

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;

    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.notification.count({
        where: { userId: user.id, readAt: null },
      }),
    ]);

    return NextResponse.json({
      unreadCount,
      notifications: items.map((item) => ({
        id: item.id,
        actor_id: item.actorId,
        actor_name: item.actorName,
        kind: item.kind,
        title: item.title,
        body: item.body,
        href: item.href,
        read_at: item.readAt?.toISOString() ?? null,
        created_at: item.createdAt.toISOString(),
      })),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить уведомления");
  }
}

export async function PATCH(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;

    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректные параметры");

    const now = new Date();
    if (parsed.data.all) {
      await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: now } });
    } else if (parsed.data.id) {
      await prisma.notification.updateMany({ where: { id: parsed.data.id, userId: user.id, readAt: null }, data: { readAt: now } });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить уведомления");
  }
}

export async function DELETE(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;

    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректные параметры");

    if (parsed.data.all) {
      await prisma.notification.deleteMany({ where: { userId: user.id, readAt: { not: null } } });
    } else if (parsed.data.id) {
      await prisma.notification.deleteMany({ where: { id: parsed.data.id, userId: user.id } });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить уведомления");
  }
}
