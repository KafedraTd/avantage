import { NextResponse } from "next/server";
import { errorResponse, isResponse, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

// Lightweight contract picker for task stickers — available to every authenticated user.
// Finance details (rates etc.) stay behind the management dictionaries endpoint.
export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const customer = new URL(request.url).searchParams.get("customer")?.trim() ?? "";
    const contracts = await prisma.financeContract.findMany({
      where: customer ? { customer: { equals: customer, mode: "insensitive" } } : {},
      orderBy: { createdAt: "desc" },
      take: 500,
      select: { id: true, contractNumber: true, contractDate: true, customer: true },
    });
    return NextResponse.json({ contracts });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить договоры");
  }
}
