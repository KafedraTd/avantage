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

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(10000).nullable().optional(),
  priority: prioritySchema.nullable().optional(),
  responsibleId: z.string().uuid().nullable().optional(),
  assigneeIds: z.array(z.string().uuid()).max(50).optional(),
  stickerIds: z.array(z.string().uuid()).max(200).optional(),
  sourceTaskId: z.string().uuid().optional(),
});

export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    const templates = await prisma.taskTemplate.findMany({ where: { projectId: id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
    return NextResponse.json({ templates: templates.map(serializeTaskTemplate) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить шаблоны задач");
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    if (!canManageProject(membership.role)) return badRequest("Только управляющий может менять шаблоны задач", 403);
    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Некорректный шаблон задачи");
    const input = parsed.data;
    const source = input.sourceTaskId ? await prisma.task.findFirst({ where: { id: input.sourceTaskId, projectId: id }, include: { assignees: true, stickers: true } }) : null;
    if (input.sourceTaskId && !source) return badRequest("Исходная задача не найдена", 404);
    const values = {
      description: input.description !== undefined ? input.description : source?.description ?? null,
      priority: input.priority !== undefined ? input.priority : source?.priority ?? null,
      responsibleId: input.responsibleId !== undefined ? input.responsibleId : source?.responsibleId ?? null,
      assigneeIds: [...new Set(input.assigneeIds ?? source?.assignees.map((assignee) => assignee.userId) ?? [])],
      stickerIds: [...new Set(input.stickerIds ?? source?.stickers.map((sticker) => sticker.stickerId) ?? [])],
    };
    const validationError = await validateTemplateFields(id, values);
    if (validationError) return badRequest(validationError);
    const last = await prisma.taskTemplate.findFirst({ where: { projectId: id }, orderBy: { position: "desc" }, select: { position: true } });
    const template = await prisma.taskTemplate.create({
      data: { projectId: id, name: input.name, position: (last?.position ?? -1) + 1, ...values },
    });
    publishProjectEvent(id, "project");
    return NextResponse.json({ template: serializeTaskTemplate(template) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать шаблон задачи");
  }
}
