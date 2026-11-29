import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function dueReminders(userId: string): Prisma.TaskWhereInput {
  return {
    assignees: { some: { userId } },
    project: { members: { some: { userId } } },
    completedAt: null,
    archivedAt: null,
    remindAt: { lte: new Date() },
    reminderDismissed: false,
  };
}

function visibleReminder<T extends { remindAt: Date | null; reminderRevision: number; reminderDismissals: { remindAt: Date; reminderRevision: number }[] }>(task: T) {
  return !task.reminderDismissals.some((dismissal) => dismissal.reminderRevision === task.reminderRevision && dismissal.remindAt.getTime() === task.remindAt?.getTime());
}

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const tasks = await prisma.task.findMany({
      where: dueReminders(user.id),
      orderBy: [{ remindAt: "asc" }, { id: "asc" }],
      select: {
        id: true, projectId: true, title: true, remindAt: true, reminderRevision: true, dueDate: true, dueStartDate: true, dueTime: true, dueStartTime: true,
        reminderDismissals: { where: { userId: user.id }, select: { remindAt: true, reminderRevision: true } },
      },
      take: 50,
    });
    const reminders = tasks.filter(visibleReminder).slice(0, 10).map(({ reminderDismissals: _reminderDismissals, ...task }) => task);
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
    const { taskId, reminderRevision } = parsed.data;
    const remindAt = new Date(parsed.data.remindAt);
    const task = await prisma.task.findFirst({
      where: { ...dueReminders(user.id), id: taskId, reminderRevision, AND: { remindAt } },
      select: { id: true },
    });
    if (task) {
      await prisma.taskReminderDismissal.upsert({
        where: { taskId_userId_reminderRevision: { taskId, userId: user.id, reminderRevision } },
        update: { remindAt },
        create: { taskId, userId: user.id, reminderRevision, remindAt },
      });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось закрыть напоминание");
  }
}
