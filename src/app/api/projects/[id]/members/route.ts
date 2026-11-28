import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, rejectCrossSiteRequest, requireMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({ email: z.string().trim().email().max(255) });
const INVITATION_DAYS = 14;

function invitationOrigin(request: Request) {
  return request.headers.get("origin") ?? new URL(request.url).origin;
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
