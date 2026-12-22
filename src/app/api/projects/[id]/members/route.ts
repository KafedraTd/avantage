import { randomBytes } from "crypto";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, rejectCrossSiteRequest, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { joinFullName, splitFullName } from "@/server/names";
import { serializeMember } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({
  email: z.string().trim().email().max(255),
  position: z.string().trim().max(100).default(""),
  department: z.string().trim().max(100).default(""),
  hrRole: z.string().trim().max(100).default(""),
  projectIds: z.array(z.string().uuid()).max(50).optional(),
});
const INVITATION_DAYS = 14;

async function syncHrEmployee(userId: string, patch: { position?: string; department?: string; hrRole?: string }) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { fullName: true, email: true } });
  if (!user) return;
  const existing = await prisma.hrEmployee.findUnique({ where: { userId } });
  if (existing) {
    const data: Record<string, string> = {};
    // The privileged title "Руководитель" grants destructive project rights, so it can only be
    // assigned from the management-only HR section — never via project member edits.
    if (patch.position !== undefined && patch.position !== "Руководитель") data.position = patch.position;
    if (patch.department !== undefined) data.department = patch.department;
    if (patch.hrRole !== undefined) data.hrRole = patch.hrRole;
    if (Object.keys(data).length) await prisma.hrEmployee.update({ where: { userId }, data });
  } else {
    const parts = splitFullName(user.fullName || user.email);
    await prisma.hrEmployee.create({
      data: {
        userId,
        ...parts,
        fullName: joinFullName(parts) || user.email,
        position: patch.position === "Руководитель" ? "" : (patch.position ?? ""),
        department: patch.department ?? "",
        hrRole: patch.hrRole ?? "",
      },
    });
  }
}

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
    let invitations: { email: string; position: string; department: string; hrRole: string; extraProjectIds: unknown }[] = [];
    if (canManageProject(membership.role)) {
      const pending = await prisma.projectInvitation.findMany({
        where: { projectId: id, acceptedAt: null, expiresAt: { gt: new Date() } },
        select: { email: true, position: true, department: true, hrRole: true, extraProjectIds: true },
      });
      invitations = pending;
    }
    return NextResponse.json({
      members: members.map((member) => ({ ...serializeMember(member), full_name: member.user.fullName, email: member.user.email, avatar_url: member.user.avatarUrl })),
      invitations,
    });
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

    // Extra projects the invitee should also gain access to (inviter must manage each of them)
    const requestedIds = (parsed.data.projectIds ?? []).filter((pid) => pid !== id);
    let extraProjectIds: string[] = [];
    if (requestedIds.length) {
      const extraMemberships = await prisma.projectMember.findMany({
        where: { projectId: { in: requestedIds }, userId: user.id },
        select: { projectId: true, role: true },
      });
      const manageable = new Set(extraMemberships.filter((m) => canManageProject(m.role)).map((m) => m.projectId));
      extraProjectIds = requestedIds.filter((pid) => manageable.has(pid));
    }

    const invitedUser = await prisma.user.findUnique({ where: { email } });
    if (invitedUser) {
      const existingMember = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: id, userId: invitedUser.id } } });
      if (existingMember && extraProjectIds.length === 0) return badRequest("Пользователь уже участник проекта", 409);
    }

    const now = new Date();
    const existingInvitation = await prisma.projectInvitation.findFirst({
      where: { projectId: id, email, acceptedAt: null, expiresAt: { gt: now } },
    });
    const invitation = existingInvitation
      ? await prisma.projectInvitation.update({
          where: { id: existingInvitation.id },
          data: {
            extraProjectIds,
            position: parsed.data.position,
            department: parsed.data.department,
            hrRole: parsed.data.hrRole,
          },
        })
      : await prisma.projectInvitation.create({
          data: {
            token: randomBytes(24).toString("base64url"),
            email,
            position: parsed.data.position,
            department: parsed.data.department,
            hrRole: parsed.data.hrRole,
            extraProjectIds,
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
  hrRole: z.string().trim().max(100).optional(),
}).refine((value) => value.role !== undefined || value.department !== undefined || value.position !== undefined || value.hrRole !== undefined);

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
      if (parsed.data.department || parsed.data.position !== undefined || parsed.data.hrRole) {
        const project = await tx.project.findUnique({ where: { id }, select: { departmentOptions: true, positionOptions: true, roleOptions: true } });
        if (project) await tx.project.update({ where: { id }, data: {
          departmentOptions: parsed.data.department && !project.departmentOptions.includes(parsed.data.department) ? [...project.departmentOptions, parsed.data.department].sort() : project.departmentOptions,
          positionOptions: parsed.data.position && !project.positionOptions.includes(parsed.data.position) ? [...project.positionOptions, parsed.data.position].sort() : project.positionOptions,
          roleOptions: parsed.data.hrRole && !project.roleOptions.includes(parsed.data.hrRole) ? [...project.roleOptions, parsed.data.hrRole].sort() : project.roleOptions,
        } });
      }
      return tx.projectMember.update({
        where: { projectId_userId: { projectId: id, userId: parsed.data.userId } },
        data: {
          ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
          ...(parsed.data.department !== undefined ? { department: parsed.data.department } : {}),
          ...(parsed.data.position !== undefined ? { position: parsed.data.position } : {}),
          ...(parsed.data.hrRole !== undefined ? { hrRole: parsed.data.hrRole } : {}),
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (isResponse(updated)) return updated;
    await syncHrEmployee(parsed.data.userId, {
      position: parsed.data.position,
      department: parsed.data.department,
      hrRole: parsed.data.hrRole,
    });
    publishProjectEvent(id);
    return NextResponse.json({ member: serializeMember(updated) });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить участника");
  }
}
