import { NextResponse } from "next/server";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";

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

    await prisma.$transaction([
      prisma.projectMember.upsert({
        where: { projectId_userId: { projectId: invitation.projectId, userId: user.id } },
        create: { projectId: invitation.projectId, userId: user.id, role: invitation.role },
        update: {},
      }),
      prisma.companyMember.upsert({
        where: { userId: user.id },
        create: { userId: user.id },
        update: {},
      }),
      prisma.projectInvitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } }),
    ]);
    publishProjectEvent(invitation.projectId, "project");
    return NextResponse.json({ project: invitationResponse(invitation).project });
  } catch (error) {
    return errorResponse(error, "Не удалось принять приглашение");
  }
}
