import { NextResponse } from "next/server";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeTransferRule } from "@/server/serializers";
import { transferRuleSchema, validateTransferRule } from "@/server/transfer-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

async function load(id: string, userId: string) {
  const rule = await prisma.taskTransferRule.findUnique({ where: { id } });
  if (!rule) return { rule: null, membership: null };
  const membership = await requireMembership(rule.projectId, userId);
  return { rule, membership };
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { rule, membership } = await load(id, user.id);
    if (!rule) return badRequest("Правило передачи не найдено", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    if (!canManageProject(membership.role)) return badRequest("Только управляющий может менять правила передачи", 403);
    const parsed = transferRuleSchema.partial().safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректное правило передачи");
    const merged = {
      name: parsed.data.name ?? rule.name,
      targetProjectId: parsed.data.targetProjectId ?? rule.targetProjectId,
      targetColumnId: parsed.data.targetColumnId ?? rule.targetColumnId,
      sourceColumnIds: parsed.data.sourceColumnIds ?? (Array.isArray(rule.sourceColumnIds) ? rule.sourceColumnIds as string[] : []),
      removeAssignees: parsed.data.removeAssignees ?? rule.removeAssignees,
      removeAssigneesMode: parsed.data.removeAssigneesMode ?? rule.removeAssigneesMode as "all" | "all_except_actor" | "specific",
      removeAssigneeIds: parsed.data.removeAssigneeIds ?? (Array.isArray(rule.removeAssigneeIds) ? rule.removeAssigneeIds as string[] : []),
      addAssigneeIds: parsed.data.addAssigneeIds ?? (Array.isArray(rule.addAssigneeIds) ? rule.addAssigneeIds as string[] : []),
      removeStickers: parsed.data.removeStickers ?? rule.removeStickers,
      removeStickersMode: parsed.data.removeStickersMode ?? rule.removeStickersMode as "all" | "specific",
      removeStickerIds: parsed.data.removeStickerIds ?? (Array.isArray(rule.removeStickerIds) ? rule.removeStickerIds as string[] : []),
      addStickerIds: parsed.data.addStickerIds ?? (Array.isArray(rule.addStickerIds) ? rule.addStickerIds as string[] : []),
    };
    const targetMembership = await requireMembership(merged.targetProjectId, user.id);
    if (!targetMembership) return badRequest("Нет доступа к проекту назначения", 403);
    const validationError = await validateTransferRule(rule.projectId, merged);
    if (validationError) return badRequest(validationError);
    const updated = await prisma.taskTransferRule.update({ where: { id }, data: merged });
    publishProjectEvent(rule.projectId, "project");
    return NextResponse.json({ rule: serializeTransferRule(updated) });
  } catch (error) {
    return errorResponse(error, "Не удалось сохранить правило передачи");
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { rule, membership } = await load(id, user.id);
    if (!rule) return badRequest("Правило передачи не найдено", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    if (!canManageProject(membership.role)) return badRequest("Только управляющий может менять правила передачи", 403);
    await prisma.taskTransferRule.delete({ where: { id } });
    publishProjectEvent(rule.projectId, "project");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить правило передачи");
  }
}
