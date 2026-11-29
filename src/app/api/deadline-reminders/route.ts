import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function dueReminders(userId: string): Prisma.TaskWhereInput {
  return {
    assigneeId: userId,
    project: { members: { some: { userId } } },
    completedAt: null,
    archivedAt: null,
    remindAt: { lte: new Date() },
    reminderDismissed: false,
  };
}

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const reminders = await prisma.task.findMany({
      where: dueReminders(user.id),
      orderBy: [{ remindAt: "asc" }, { id: "asc" }],
      select: { id: true, projectId: true, title: true, remindAt: true, reminderRevision: true, dueDate: true, dueStartDate: true, dueTime: true, dueStartTime: true },
      take: 10,
    });
    return NextResponse.json({ reminders }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить напоминания");
  }
}

const dismissSchema = z.object({ taskId: z.uuid(), remindAt: z.iso.datetime(), reminderRevision: z.number().int().min(0).max(2147483647) });

export async function PATCH(request: Request) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const parsed = dismissSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректное напоминание");
    const { taskId, remindAt, reminderRevision } = parsed.data;
    await prisma.task.updateMany({
      where: { ...dueReminders(user.id), id: taskId, reminderRevision, AND: { remindAt: new Date(remindAt) } },
      data: { reminderDismissed: true },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось закрыть напоминание");
  }
}
