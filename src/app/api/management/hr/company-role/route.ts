import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["admin", "member"]),
});

// Only the company owner can grant or revoke access to the «Управление» section (admin role).
export async function POST(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const requester = await prisma.companyMember.findUnique({ where: { userId: user.id } });
    if (requester?.role !== "owner") return badRequest("Только владелец компании может назначать доступ к управлению", 403);

    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректные параметры роли");
    if (parsed.data.userId === user.id) return badRequest("Нельзя изменить собственную роль владельца");

    const target = await prisma.companyMember.upsert({
      where: { userId: parsed.data.userId },
      create: { userId: parsed.data.userId, role: parsed.data.role },
      update: { role: parsed.data.role },
    });
    return NextResponse.json({ ok: true, role: target.role });
  } catch (error) {
    return errorResponse(error, "Не удалось изменить роль");
  }
}
