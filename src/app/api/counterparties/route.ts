import { NextResponse } from "next/server";
import { errorResponse, isResponse, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Read-only counterparties directory (names only) for the «Заказчик» sticker — any authenticated user.
export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const counterparties = await prisma.financeCounterparty.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
    return NextResponse.json({ counterparties });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить контрагентов");
  }
}
