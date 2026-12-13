import { NextResponse } from "next/server";
import { errorResponse, isResponse, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { serializeTask } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const tasks = await prisma.task.findMany({
      where: { OR: [{ assignees: { some: { userId: user.id } } }, { responsibleId: user.id }] },
      include: { project: true, column: true, assignees: true },
      orderBy: { updatedAt: "desc" },
    });
    return NextResponse.json({
      tasks: tasks.map((task) => ({
        ...serializeTask(task),
        project_name: task.project.name,
        project_color: task.project.color,
        column_title: task.column.title,
        is_responsible: task.responsibleId === user.id,
      })),
    });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить задачи");
  }
}
