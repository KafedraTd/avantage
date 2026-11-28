import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeMember, serializeUser } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({ email: z.string().trim().email() });

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership || !canManageProject(membership.role)) return badRequest("Приглашать участников могут владелец или менеджер", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Введите корректный email");

    const invitedUser = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
    if (!invitedUser) return badRequest("Пользователь с таким email не найден. Он должен сначала зарегистрироваться.", 404);
    const existing = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: id, userId: invitedUser.id } } });
    if (existing) return badRequest("Пользователь уже участник проекта", 409);

    const member = await prisma.projectMember.create({ data: { projectId: id, userId: invitedUser.id, role: "member" } });
    publishProjectEvent(id, "project");
    return NextResponse.json({ member: serializeMember(member), profile: serializeUser(invitedUser) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось добавить участника");
  }
}
