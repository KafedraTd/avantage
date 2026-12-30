import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

// Finance services available for task milestone marks — read-only for project members
export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success) return badRequest("Некорректный ID проекта", 400);
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const services = await prisma.financeService.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, price: true } });
    return NextResponse.json({ services });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить услуги");
  }
}
