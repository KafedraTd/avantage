import { NextResponse } from "next/server";
import { errorResponse, isResponse, requireCompanyMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { serializeUser } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const membership = await requireCompanyMembership(user.id);
    if (!membership) return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
    const members = await prisma.companyMember.findMany({ include: { user: true } });
    return NextResponse.json({ profiles: members.map((member) => serializeUser(member.user)) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить пользователей");
  }
}
