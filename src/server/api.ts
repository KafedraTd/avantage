import { NextResponse } from "next/server";
import type { User } from "@prisma/client";
import { getCurrentUser } from "@/server/auth";
import { prisma } from "@/server/prisma";

export function errorResponse(error: unknown, fallback = "Внутренняя ошибка сервера") {
  console.error(error);
  const statusCode = typeof error === "object" && error !== null && "statusCode" in error && typeof (error as { statusCode: unknown }).statusCode === "number" ? (error as { statusCode: number }).statusCode : 500;
  const message = statusCode !== 500 && error instanceof Error ? error.message : fallback;
  return NextResponse.json({ error: message }, { status: statusCode });
}

export function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function rejectCrossSiteRequest(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  const host = request.headers.get("host");
  try {
    if (!host || new URL(origin).host !== host) {
      return badRequest("Недопустимый источник запроса", 403);
    }
  } catch {
    return badRequest("Недопустимый источник запроса", 403);
  }
  return null;
}

export async function requireUser(): Promise<User | NextResponse> {
  const user = await getCurrentUser();
  if (!user) return badRequest("Необходима авторизация", 401);
  return user;
}

export function isResponse(value: unknown): value is NextResponse {
  return value instanceof NextResponse;
}

export async function requireCompanyMembership(userId: string) {
  return prisma.companyMember.findUnique({ where: { userId } });
}

export async function requireManagementAccess(userId: string) {
  const member = await prisma.companyMember.findUnique({ where: { userId } });
  if (!member) return null;
  return member.role === "owner" || member.role === "admin" ? member : null;
}

export async function getMembership(projectId: string, userId: string) {
  return prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
  });
}

export async function requireMembership(projectId: string, userId: string) {
  const membership = await getMembership(projectId, userId);
  if (!membership) return null;
  return membership;
}

export function canManageProject(role?: string | null) {
  return role === "owner" || role === "manager";
}
