import { NextResponse } from "next/server";
import { errorResponse, isResponse, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Read-only services directory for sticker editors — available to any authenticated user.
export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const membership = await prisma.companyMember.findUnique({ where: { userId: user.id } }) ?? await prisma.projectMember.findFirst({ where: { userId: user.id } });
    if (!membership) return NextResponse.json({ services: [] });
    const services = await prisma.financeService.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
    return NextResponse.json({ services });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить услуги");
  }
}
