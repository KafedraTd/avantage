import { NextResponse } from "next/server";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeColumn, serializeMember, serializeProject, serializeSticker, serializeTransferRule, serializeUser } from "@/server/serializers";
import { transferRuleSchema, validateTransferRule } from "@/server/transfer-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    const [rules, memberships] = await Promise.all([
      prisma.taskTransferRule.findMany({ where: { projectId: id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
      prisma.projectMember.findMany({ where: { userId: user.id }, include: { project: { include: { columns: { orderBy: { position: "asc" } }, stickers: { orderBy: { position: "asc" } }, members: { include: { user: true } } } } } }),
    ]);
    const projects = memberships.map(({ project }) => ({
      project: serializeProject(project),
      columns: project.columns.map(serializeColumn),
      stickers: project.stickers.map(serializeSticker),
      members: project.members.map(serializeMember),
      profiles: project.members.map((member) => serializeUser(member.user)),
    }));
    return NextResponse.json({ rules: rules.map(serializeTransferRule), projects });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить правила передачи");
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    if (!canManageProject(membership.role)) return badRequest("Только управляющий может менять правила передачи", 403);
    const parsed = transferRuleSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректное правило передачи");
    const input = parsed.data;
    const targetMembership = await requireMembership(input.targetProjectId, user.id);
    if (!targetMembership) return badRequest("Нет доступа к проекту назначения", 403);
    const validationError = await validateTransferRule(id, input);
    if (validationError) return badRequest(validationError);
    const last = await prisma.taskTransferRule.findFirst({ where: { projectId: id }, orderBy: { position: "desc" }, select: { position: true } });
    const rule = await prisma.taskTransferRule.create({ data: { projectId: id, position: (last?.position ?? -1) + 1, ...input } });
    publishProjectEvent(id, "project");
    return NextResponse.json({ rule: serializeTransferRule(rule) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать правило передачи");
  }
}
