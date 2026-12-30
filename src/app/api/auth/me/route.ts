import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { prisma } from "@/server/prisma";
import { badRequest } from "@/server/api";
import { serializeUser } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return badRequest("Необходима авторизация", 401);
  const hr = await prisma.hrEmployee.findUnique({ where: { userId: user.id }, select: { position: true } });
  return NextResponse.json({ user: { ...serializeUser(user), hr_position: hr?.position ?? "" } });
}
