import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeTaskTemplate } from "@/server/serializers";
import { prioritySchema } from "@/server/system-stickers";
import { validateTemplateFields } from "@/server/task-templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(10000).nullable().optional(),
  priority: prioritySchema.nullable().optional(),
  responsibleId: z.string().uuid().nullable().optional(),
  assigneeIds: z.array(z.string().uuid()).max(50).optional(),
  stickerIds: z.array(z.string().uuid()).max(200).optional(),
});

async function load(id: string, userId: string) {
  const template = await prisma.taskTemplate.findUnique({ where: { id } });
  if (!template) return { template: null, membership: null };
  const membership = await requireMembership(template.projectId, userId);
  return { template, membership };
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { template, membership } = await load(id, user.id);
    if (!template) return badRequest("Шаблон не найден", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    if (!canManageProject(membership.role)) return badRequest("Только управляющий может менять шаблоны задач", 403);
    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректный шаблон задачи");
    const input = parsed.data;
    const validationError = await validateTemplateFields(template.projectId, {
      responsibleId: input.responsibleId !== undefined ? input.responsibleId : template.responsibleId,
      assigneeIds: input.assigneeIds !== undefined ? input.assigneeIds : template.assigneeIds as string[],
      stickerIds: input.stickerIds !== undefined ? input.stickerIds : template.stickerIds as string[],
    });
    if (validationError) return badRequest(validationError);
    const updated = await prisma.taskTemplate.update({ where: { id }, data: input });
    publishProjectEvent(template.projectId, "project");
    return NextResponse.json({ template: serializeTaskTemplate(updated) });
  } catch (error) {
    return errorResponse(error, "Не удалось сохранить шаблон задачи");
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const { template, membership } = await load(id, user.id);
    if (!template) return badRequest("Шаблон не найден", 404);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    if (!canManageProject(membership.role)) return badRequest("Только управляющий может менять шаблоны задач", 403);
    await prisma.taskTemplate.delete({ where: { id } });
    publishProjectEvent(template.projectId, "project");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить шаблон задачи");
  }
}
