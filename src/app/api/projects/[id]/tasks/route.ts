import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeTask } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({
  title: z.string().trim().min(1).max(300),
  columnId: z.string().uuid(),
});

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Введите название задачи");

    const column = await prisma.boardColumn.findFirst({ where: { id: parsed.data.columnId, projectId: id } });
    if (!column) return badRequest("Колонка не найдена", 404);
    const position = await prisma.task.count({ where: { columnId: column.id } });
    const task = await prisma.task.create({
      data: {
        projectId: id,
        columnId: column.id,
        title: parsed.data.title,
        position,
        createdById: user.id,
      },
    });
    publishProjectEvent(id);
    return NextResponse.json({ task: serializeTask(task) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать задачу");
  }
}
