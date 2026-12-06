import { randomBytes } from "crypto";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, rejectCrossSiteRequest, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeMember } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({ email: z.string().trim().email().max(255) });
const INVITATION_DAYS = 14;

function invitationOrigin(request: Request) {
  return request.headers.get("origin") ?? new URL(request.url).origin;
}

export async function GET(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    const members = await prisma.projectMember.findMany({ where: { projectId: id }, include: { user: { select: { id: true, fullName: true, email: true, avatarUrl: true } } }, orderBy: { createdAt: "asc" } });
    return NextResponse.json({ members: members.map((member) => ({ ...serializeMember(member), full_name: member.user.fullName, email: member.user.email, avatar_url: member.user.avatarUrl })) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить участников проекта");
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership || !canManageProject(membership.role)) return badRequest("Приглашать участников могут владелец или менеджер", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Введите корректный email");

    const email = parsed.data.email.toLowerCase();
    const invitedUser = await prisma.user.findUnique({ where: { email } });
    if (invitedUser) {
      const existingMember = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: id, userId: invitedUser.id } } });
      if (existingMember) return badRequest("Пользователь уже участник проекта", 409);
    }

    const now = new Date();
    const existingInvitation = await prisma.projectInvitation.findFirst({
      where: { projectId: id, email, acceptedAt: null, expiresAt: { gt: now } },
    });
    const invitation = existingInvitation ?? await prisma.projectInvitation.create({
      data: {
        token: randomBytes(24).toString("base64url"),
        email,
        projectId: id,
        invitedById: user.id,
        expiresAt: new Date(now.getTime() + INVITATION_DAYS * 24 * 60 * 60 * 1000),
      },
    });

    return NextResponse.json({
      invitation: {
        email: invitation.email,
        expires_at: invitation.expiresAt.toISOString(),
      },
      invite_url: `${invitationOrigin(request)}/invite/${invitation.token}`,
    }, { status: existingInvitation ? 200 : 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать приглашение");
  }
}

const updateSchema = z.object({
  userId: z.uuid(),
  role: z.enum(["manager", "member"]).optional(),
  department: z.string().trim().min(1).max(100).optional(),
  position: z.string().trim().max(100).optional(),
}).refine((value) => value.role !== undefined || value.department !== undefined || value.position !== undefined);

export async function PATCH(request: Request, { params }: Context) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const parsed = updateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректные данные участника");
    const updated = await prisma.$transaction(async (tx) => {
      const caller = await tx.projectMember.findUnique({
        where: { projectId_userId: { projectId: id, userId: user.id } },
        select: { role: true },
      });
      if (!caller || !canManageProject(caller.role)) return badRequest("Изменять участников могут владелец или управляющий", 403);
      const target = await tx.projectMember.findUnique({
        where: { projectId_userId: { projectId: id, userId: parsed.data.userId } },
      });
      if (!target) return badRequest("Участник не найден", 404);
      if (target.role === "owner") return badRequest("Роль и отдел владельца проекта изменить нельзя", 400);
      if (parsed.data.department || parsed.data.position !== undefined) {
        const project = await tx.project.findUnique({ where: { id }, select: { departmentOptions: true, positionOptions: true } });
        if (project) await tx.project.update({ where: { id }, data: {
          departmentOptions: parsed.data.department && !project.departmentOptions.includes(parsed.data.department) ? [...project.departmentOptions, parsed.data.department].sort() : project.departmentOptions,
          positionOptions: parsed.data.position && !project.positionOptions.includes(parsed.data.position) ? [...project.positionOptions, parsed.data.position].sort() : project.positionOptions,
        } });
      }
      return tx.projectMember.update({
        where: { projectId_userId: { projectId: id, userId: parsed.data.userId } },
        data: {
          ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
          ...(parsed.data.department !== undefined ? { department: parsed.data.department } : {}),
          ...(parsed.data.position !== undefined ? { position: parsed.data.position } : {}),
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (isResponse(updated)) return updated;
    publishProjectEvent(id);
    return NextResponse.json({ member: serializeMember(updated) });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить участника");
  }
}
