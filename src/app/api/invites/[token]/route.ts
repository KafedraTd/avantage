import { NextResponse } from "next/server";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { joinFullName, splitFullName } from "@/server/names";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ token: string }> };

const invitationInclude = {
  project: true,
  invitedBy: true,
} as const;

function invitationResponse(invitation: {
  email: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  project: { id: string; name: string };
  invitedBy: { fullName: string | null; email: string };
}) {
  return {
    email: invitation.email,
    expires_at: invitation.expiresAt.toISOString(),
    accepted: invitation.acceptedAt !== null,
    project: {
      id: invitation.project.id,
      name: invitation.project.name,
    },
    invited_by: invitation.invitedBy.fullName || invitation.invitedBy.email,
  };
}

export async function GET(_request: Request, { params }: Context) {
  try {
    const { token } = await params;
    const invitation = await prisma.projectInvitation.findUnique({ where: { token }, include: invitationInclude });
    if (!invitation) return badRequest("Приглашение не найдено", 404);
    if (invitation.expiresAt < new Date() && !invitation.acceptedAt) return badRequest("Срок действия приглашения истёк", 410);
    return NextResponse.json({ invitation: invitationResponse(invitation) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить приглашение");
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { token } = await params;
    const invitation = await prisma.projectInvitation.findUnique({ where: { token }, include: invitationInclude });
    if (!invitation) return badRequest("Приглашение не найдено", 404);
    if (invitation.acceptedAt) return badRequest("Приглашение уже использовано", 409);
    if (invitation.expiresAt < new Date()) return badRequest("Срок действия приглашения истёк", 410);
    if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
      return badRequest(`Войдите под email ${invitation.email}, чтобы принять приглашение`, 403);
    }

    const extraIds = Array.isArray(invitation.extraProjectIds)
      ? (invitation.extraProjectIds as unknown[]).filter((v): v is string => typeof v === "string")
      : [];
    const allProjectIds = [...new Set([invitation.projectId, ...extraIds])];
    const existingProjects = await prisma.project.findMany({ where: { id: { in: allProjectIds } }, select: { id: true } });
    const validProjectIds = existingProjects.map((pr) => pr.id);

    await prisma.$transaction([
      ...validProjectIds.map((pid) =>
        prisma.projectMember.upsert({
          where: { projectId_userId: { projectId: pid, userId: user.id } },
          create: {
            projectId: pid,
            userId: user.id,
            role: invitation.role,
            position: invitation.position,
            department: invitation.department || "Основной отдел",
            hrRole: invitation.hrRole,
          },
          update: {},
        })
      ),
      prisma.companyMember.upsert({
        where: { userId: user.id },
        create: { userId: user.id },
        update: {},
      }),
      prisma.projectInvitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } }),
    ]);

    // Ensure invited user's HR employee card exists with invitation data
    const existingEmployee = await prisma.hrEmployee.findUnique({ where: { userId: user.id } });
    if (existingEmployee) {
      const patch: Record<string, string> = {};
      if (invitation.position && invitation.position !== "Руководитель") patch.position = invitation.position;
      if (invitation.department) patch.department = invitation.department;
      if (invitation.hrRole) patch.hrRole = invitation.hrRole;
      if (Object.keys(patch).length) {
        await prisma.hrEmployee.update({ where: { userId: user.id }, data: patch });
      }
    } else {
      const parts = splitFullName(user.fullName || user.email);
      await prisma.hrEmployee.create({
        data: {
          userId: user.id,
          ...parts,
          fullName: joinFullName(parts) || user.email,
          position: invitation.position === "Руководитель" ? "" : invitation.position,
          department: invitation.department,
          hrRole: invitation.hrRole,
        },
      });
    }

    // Add invitation values into project directories of every invited project
    for (const pid of validProjectIds) {
      const project = await prisma.project.findUnique({
        where: { id: pid },
        select: { departmentOptions: true, positionOptions: true, roleOptions: true },
      });
      if (!project) continue;
      const deptPatch = invitation.department && !project.departmentOptions.includes(invitation.department);
      const posPatch = invitation.position && !project.positionOptions.includes(invitation.position);
      const rolePatch = invitation.hrRole && !project.roleOptions.includes(invitation.hrRole);
      if (deptPatch || posPatch || rolePatch) {
        await prisma.project.update({
          where: { id: pid },
          data: {
            departmentOptions: deptPatch ? [...project.departmentOptions, invitation.department].sort() : project.departmentOptions,
            positionOptions: posPatch ? [...project.positionOptions, invitation.position].sort() : project.positionOptions,
            roleOptions: rolePatch ? [...project.roleOptions, invitation.hrRole].sort() : project.roleOptions,
          },
        });
      }
      publishProjectEvent(pid, "project");
    }
    return NextResponse.json({ project: invitationResponse(invitation).project });
  } catch (error) {
    return errorResponse(error, "Не удалось принять приглашение");
  }
}
