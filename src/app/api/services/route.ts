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
    const services = await prisma.financeService.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, price: true } });
    return NextResponse.json({ services });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить услуги");
  }
}
