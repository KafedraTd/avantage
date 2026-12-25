import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { normalizeCustomsDeclarations } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success) return badRequest("Некорректный ID задачи", 400);

    const task = await prisma.task.findUnique({ where: { id }, select: { id: true, projectId: true, columnId: true, columnEnteredAt: true, createdAt: true, archivedAt: true, customsDeclaration: true } });
    if (!task) return badRequest("Задача не найдена", 404);
    const membership = await requireMembership(task.projectId, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);

    // Lazily ensure the initial move row for tasks created before tracking or via duplication
    const movesCount = await prisma.taskColumnMove.count({ where: { taskId: id } });
    if (movesCount === 0) {
      const column = await prisma.boardColumn.findUnique({ where: { id: task.columnId }, select: { title: true } });
      await prisma.taskColumnMove.create({
        data: {
          taskId: id,
          columnId: task.columnId,
          columnTitle: column?.title ?? "",
          enteredAt: task.columnEnteredAt ?? task.createdAt,
        },
      }).catch(() => null);
    }

    const [moves, columns] = await Promise.all([
      prisma.taskColumnMove.findMany({
        where: { taskId: id },
        orderBy: { enteredAt: "asc" },
        include: { marks: { orderBy: { createdAt: "asc" } } },
      }),
      prisma.boardColumn.findMany({ where: { projectId: task.projectId }, orderBy: { position: "asc" }, select: { id: true, title: true, color: true, position: true } }),
    ]);

    return NextResponse.json({
      moves: moves.map((move) => ({
        id: move.id,
        columnId: move.columnId,
        columnTitle: move.columnTitle,
        enteredAt: move.enteredAt.toISOString(),
        marks: move.marks.map((mark) => ({
          id: mark.id,
          listKind: mark.listKind,
          listName: mark.listName,
          title: mark.title,
          cost: Number(mark.cost),
          markDate: mark.markDate ? mark.markDate.toISOString().slice(0, 10) : null,
          dtNumber: mark.dtNumber,
          createdBy: mark.createdBy,
          createdAt: mark.createdAt.toISOString(),
        })),
      })),
      columns,
      archivedAt: task.archivedAt?.toISOString() ?? null,
      currentColumnId: task.columnId,
      dtNumbers: normalizeCustomsDeclarations(task.customsDeclaration as never).map((decl) => `${decl.officeCode}/${decl.date}/${decl.number}`),
    });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить историю задачи");
  }
}
