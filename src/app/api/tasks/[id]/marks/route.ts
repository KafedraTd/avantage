import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { publishProjectEvent } from "@/server/events";
import { mutateDeclarationService, projectDeclarationServicesToMarks, syncMarksToFinance } from "@/server/mark-sync";
import { syncTaskToFinance } from "@/server/finance-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const markSchema = z.object({
  moveId: z.string().uuid(),
  listKind: z.enum(["services", "custom"]).default("custom"),
  listName: z.string().trim().max(120).default(""),
  title: z.string().trim().min(1).max(255),
  cost: z.number().int().min(0).max(1_000_000_000_000).default(0),
  dtNumber: z.string().trim().max(40).default(""),
  markDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

const patchSchema = z.object({
  markId: z.string().uuid(),
  title: z.string().trim().min(1).max(255).optional(),
  cost: z.number().int().min(0).max(1_000_000_000_000).optional(),
  markDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

async function loadTaskWithAccess(id: string, userId: string) {
  if (!z.string().uuid().safeParse(id).success) return { error: badRequest("Некорректный ID задачи", 400) } as const;
  const task = await prisma.task.findUnique({ where: { id }, select: { id: true, projectId: true } });
  if (!task) return { error: badRequest("Задача не найдена", 404) } as const;
  const membership = await requireMembership(task.projectId, userId);
  if (!membership) return { error: badRequest("Нет доступа к проекту", 403) } as const;
  return { task } as const;
}

export async function POST(request: Request, { params }: Context) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const access = await loadTaskWithAccess(id, user.id);
    if ("error" in access) return access.error;

    const parsed = markSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Проверьте данные метки");

    const move = await prisma.taskColumnMove.findFirst({ where: { id: parsed.data.moveId, taskId: id }, select: { id: true } });
    if (!move) return badRequest("Этап не найден для этой задачи", 404);

    const actorName = (user as { fullName?: string | null }).fullName ?? "";
    // service-kind marks bound to a DT live in the declaration itself — write through
    if (parsed.data.listKind === "services" && parsed.data.dtNumber) {
      const costRub = parsed.data.cost / 100;
      const mutated = await mutateDeclarationService(id, { type: "add", dtNumber: parsed.data.dtNumber, name: parsed.data.title, cost: costRub, date: parsed.data.markDate ?? null });
      if (mutated) {
        await projectDeclarationServicesToMarks(id).catch(() => null);
        await syncTaskToFinance(id).catch(() => null);
      } else {
        return badRequest("Не удалось добавить услугу в декларацию с этим номером ДТ", 409);
      }
    } else {
      await prisma.taskMilestoneMark.create({
        data: {
          moveId: parsed.data.moveId,
          taskId: id,
          listKind: parsed.data.listKind,
          listName: parsed.data.listName,
          dtNumber: parsed.data.dtNumber,
          title: parsed.data.title,
          cost: BigInt(parsed.data.cost),
          markDate: parsed.data.markDate ? new Date(`${parsed.data.markDate}T00:00:00Z`) : null,
          createdBy: actorName,
        },
      });
      await syncMarksToFinance(id).catch(() => null);
    }
    publishProjectEvent(access.task.projectId);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать метку");
  }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const access = await loadTaskWithAccess(id, user.id);
    if ("error" in access) return access.error;

    const parsed = patchSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Проверьте данные метки");
    const existing = await prisma.taskMilestoneMark.findFirst({ where: { id: parsed.data.markId, taskId: id } });
    if (!existing) return badRequest("Метка не найдена", 404);
    if (existing.listKind === "services" && existing.dtNumber) {
      const mutated = await mutateDeclarationService(id, {
        type: "update",
        dtNumber: existing.dtNumber,
        oldTitle: existing.title,
        oldCost: Number(existing.cost) / 100,
        newTitle: parsed.data.title ?? existing.title,
        newCost: (parsed.data.cost ?? Number(existing.cost)) / 100,
        date: parsed.data.markDate !== undefined ? parsed.data.markDate : undefined,
      });
      if (mutated) {
        await projectDeclarationServicesToMarks(id).catch(() => null);
        await syncTaskToFinance(id).catch(() => null);
      }
    } else {
      const data: { title?: string; cost?: bigint; markDate?: Date | null } = {};
      if (parsed.data.title !== undefined) data.title = parsed.data.title;
      if (parsed.data.cost !== undefined) data.cost = BigInt(parsed.data.cost);
      if (parsed.data.markDate !== undefined) data.markDate = parsed.data.markDate ? new Date(`${parsed.data.markDate}T00:00:00Z`) : null;
      await prisma.taskMilestoneMark.updateMany({ where: { id: parsed.data.markId, taskId: id }, data });
      await syncMarksToFinance(id).catch(() => null);
    }
    publishProjectEvent(access.task.projectId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить метку");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const access = await loadTaskWithAccess(id, user.id);
    if ("error" in access) return access.error;

    const body = (await request.json().catch(() => null)) as { markId?: string } | null;
    if (!body?.markId || !z.string().uuid().safeParse(body.markId).success) return badRequest("Некорректные параметры");
    const existing = await prisma.taskMilestoneMark.findFirst({ where: { id: body.markId, taskId: id } });
    if (existing?.listKind === "services" && existing.dtNumber) {
      const mutated = await mutateDeclarationService(id, { type: "remove", dtNumber: existing.dtNumber, title: existing.title, cost: Number(existing.cost) / 100 });
      if (mutated) {
        await projectDeclarationServicesToMarks(id).catch(() => null);
        await syncTaskToFinance(id).catch(() => null);
      }
    } else {
      await prisma.taskMilestoneMark.deleteMany({ where: { id: body.markId, taskId: id } });
      await syncMarksToFinance(id).catch(() => null);
    }
    publishProjectEvent(access.task.projectId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить метку");
  }
}
