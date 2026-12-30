import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireManagementAccess, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rebillLineSchema = z.object({
  serviceName: z.string().trim().max(255).default(""),
  source: z.string().trim().max(30).default(""),
  markId: z.string().uuid().nullable().optional(),
  kind: z.string().trim().max(30).default(""),
  incomingInvoice: z.string().trim().max(255).default(""),
  incomingAmount: z.number().min(-1e12).max(1e12).default(0),
  outgoingInvoice: z.string().trim().max(255).default(""),
  outgoingAmount: z.number().min(-1e12).max(1e12).default(0),
  paymentStatus: z.enum(["Оплачен", "Не оплачен"]).default("Не оплачен"),
  note: z.string().trim().max(2000).default(""),
  taxService: z.number().min(-1e12).max(1e12).default(0),
});

const costRecordSchema = z.object({
  stage: z.enum(["declarant", "invoiced", "paid"]).optional(),
  taskId: z.string().uuid().nullable().optional(),
  projectId: z.string().uuid().nullable().optional(),
  dtNumber: z.string().trim().max(128).default(""),
  dtIssueDate: z.string().trim().max(20).nullable().optional(),
  customer: z.string().trim().max(255).default(""),
  customerId: z.string().uuid().nullable().optional(),
  goodsCount: z.number().int().min(0).max(100_000).default(0),
  customsControl: z.string().trim().max(120).default(""),
  clientManager: z.string().trim().max(255).default(""),
  declarantName: z.string().trim().max(255).default(""),
  declarantNote: z.string().trim().max(4000).default(""),
  contractId: z.string().uuid().nullable().optional(),
  contractNumber: z.string().trim().max(128).default(""),
  contractDate: z.string().trim().max(20).nullable().optional(),
  invoiceNumber: z.string().trim().max(128).default(""),
  invoiceDate: z.string().trim().max(20).nullable().optional(),
  actNumber: z.string().trim().max(128).default(""),
  mainSheetPrice: z.number().min(0).max(1_000_000_000).default(0),
  extraGoodsQty: z.number().int().min(0).max(100_000).default(0),
  extraGoodsPrice: z.number().min(0).max(1_000_000_000).default(0),
  totalRub: z.number().min(0).max(1_000_000_000).default(0),
  paymentStatus: z.enum(["Оплачен", "Не оплачен"]).default("Не оплачен"),
  accountantNote: z.string().trim().max(4000).default(""),
  taxDt: z.number().min(-1e12).max(1e12).default(0),
  bktPaid: z.number().min(-1e12).max(1e12).default(0),
  bktUnpaid: z.number().min(-1e12).max(1e12).default(0),
  rebillLines: z.array(rebillLineSchema).max(50).optional(),
});

function deriveStage(data: { stage?: string; paymentStatus?: string; invoiceNumber?: string; totalRub?: number }): "declarant" | "invoiced" | "paid" {
  if (data.stage === "paid" || data.paymentStatus === "Оплачен") return "paid";
  if (data.stage === "invoiced" || (data.invoiceNumber && data.invoiceNumber.trim().length > 0) || (data.totalRub ?? 0) > 0) {
    return "invoiced";
  }
  return "declarant";
}


async function ensureServicesExist(lines: { serviceName?: string }[]) {
  const names = [...new Set(lines.map((l) => (l.serviceName ?? "").trim()).filter(Boolean))];
  if (!names.length) return;
  const existing = await prisma.financeService.findMany({ where: { name: { in: names } }, select: { name: true } });
  const known = new Set(existing.map((e) => e.name));
  const missing = names.filter((n) => !known.has(n));
  if (missing.length) await prisma.financeService.createMany({ data: missing.map((name) => ({ name })) });
}

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const records = await prisma.financeCostRecord.findMany({
      include: { rebillLines: true },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    const taskIds = [...new Set(records.map((r) => r.taskId).filter((id): id is string => Boolean(id)))];
    const marks = taskIds.length ? await prisma.taskMilestoneMark.findMany({ where: { taskId: { in: taskIds } } }) : [];
    const tasks = taskIds.length ? await prisma.task.findMany({ where: { id: { in: taskIds } }, select: { id: true, createdAt: true, title: true, roleAssignments: true, contractId: true, contractNumber: true, contractDate: true } }) : [];
    const taskById = new Map(tasks.map((t) => [t.id, t]));
    const marksByTask = new Map<string, typeof marks>();
    for (const mark of marks) {
      const list = marksByTask.get(mark.taskId) ?? [];
      list.push(mark);
      marksByTask.set(mark.taskId, list);
    }
    // declarant suggestion: DT-scoped «Ответственный» role, falling back to the task-level one
    const responsibleUserIds = new Set<string>();
    for (const t of tasks) {
      if (!Array.isArray(t.roleAssignments)) continue;
      for (const entry of t.roleAssignments as { role: string; userIds: string[] }[]) {
        if (entry.role === "Ответственный") for (const uid of entry.userIds ?? []) responsibleUserIds.add(uid);
      }
    }
    const responsibleUsers = responsibleUserIds.size
      ? await prisma.user.findMany({ where: { id: { in: [...responsibleUserIds] } }, select: { id: true, fullName: true } })
      : [];
    const nameByUserId = new Map(responsibleUsers.map((u) => [u.id, u.fullName ?? ""]));
    const declarantSuggestionByTask = new Map<string, Map<string, string>>();
    const dtMatch = (mark: string, rec: string) => mark === rec || rec.endsWith(mark) || mark.endsWith(rec);
    for (const t of tasks) {
      const scoped = new Map<string, string>();
      let taskLevel = "";
      if (Array.isArray(t.roleAssignments)) {
        for (const entry of t.roleAssignments as { role: string; userIds: string[]; dtNumber?: string }[]) {
          if (entry.role !== "Ответственный" || !entry.userIds?.length) continue;
          const name = nameByUserId.get(entry.userIds[0]) ?? "";
          if (!name) continue;
          if (entry.dtNumber) scoped.set(entry.dtNumber, name);
          else if (!taskLevel) taskLevel = name;
        }
      }
      scoped.set("", taskLevel);
      declarantSuggestionByTask.set(t.id, scoped);
    }
    const hrGet = await prisma.hrEmployee.findUnique({ where: { userId: user.id }, select: { position: true } });
    const posGet = (hrGet?.position ?? "").toLowerCase();
    const canSeeBktGet = !posGet || posGet.includes("владелец") || posGet.includes("руководитель");
    const enriched = records.map((r) => ({
      ...r,
      ...(canSeeBktGet ? {} : { bktPaid: 0, bktUnpaid: 0 }),
      taskCreatedAt: r.taskId ? taskById.get(r.taskId)?.createdAt.toISOString() ?? null : null,
      taskTitle: r.taskId ? taskById.get(r.taskId)?.title ?? null : null,
      declarantSuggestion: (() => {
        const scoped = r.taskId ? declarantSuggestionByTask.get(r.taskId) : null;
        if (!scoped) return null;
        const recDt = (r.dtNumber ?? "").trim();
        for (const [dtKey, name] of scoped) {
          if (dtKey && recDt && dtMatch(dtKey, recDt)) return name;
        }
        return scoped.get("") || null;
      })(),
      contractSuggestion: r.taskId ? (taskById.get(r.taskId)?.contractId ?? null) : null,
      taskMarks: (marksByTask.get(r.taskId ?? "") ?? []).map((m) => ({
        id: m.id,
        title: m.title,
        listKind: m.listKind,
        listName: m.listName,
        dtNumber: m.dtNumber,
        shared: !m.dtNumber,
        cost: Number(m.cost),
        markDate: m.markDate ? m.markDate.toISOString().slice(0, 10) : null,
        createdAt: m.createdAt.toISOString(),
      })),
    }));
    return NextResponse.json({ records: enriched });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить расчёты стоимости");
  }
}

export async function POST(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const parsed = costRecordSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Проверьте поля расчёта стоимости");

    const { rebillLines = [], ...fields } = parsed.data;
    await ensureServicesExist(rebillLines);
    const stage = fields.stage ?? deriveStage(fields);
    const paymentStatus = stage === "paid" ? "Оплачен" : fields.paymentStatus;

    const record = await prisma.financeCostRecord.create({
      data: {
        ...fields,
        stage,
        paymentStatus,
        authorId: user.id,
        rebillLines: rebillLines.length ? { create: rebillLines.map((l) => ({ ...l, source: l.source || "manual" })) } : undefined,
      },
      include: { rebillLines: true },
    });
    if (record.taskId) {
      const { backfillManualLinesToMarks, writeBackLineEdits } = await import("@/server/mark-sync");
      await writeBackLineEdits(record.id).catch(() => null);
      await backfillManualLinesToMarks(record.id).catch(() => null);
    }
    const fresh = await prisma.financeCostRecord.findUnique({ where: { id: record.id }, include: { rebillLines: true } });
    return NextResponse.json({ record: fresh ?? record }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать расчёт стоимости");
  }
}

const costRecordUpdateSchema = z.object({
  stage: z.enum(["declarant", "invoiced", "paid"]).optional(),
  taskId: z.string().uuid().nullable().optional(),
  projectId: z.string().uuid().nullable().optional(),
  dtNumber: z.string().trim().max(128).optional(),
  dtIssueDate: z.string().trim().max(20).nullable().optional(),
  customer: z.string().trim().max(255).optional(),
  customerId: z.string().uuid().nullable().optional(),
  goodsCount: z.number().int().min(0).max(100_000).optional(),
  customsControl: z.string().trim().max(120).optional(),
  clientManager: z.string().trim().max(255).optional(),
  declarantName: z.string().trim().max(255).optional(),
  declarantNote: z.string().trim().max(4000).optional(),
  contractId: z.string().uuid().nullable().optional(),
  contractNumber: z.string().trim().max(128).optional(),
  contractDate: z.string().trim().max(20).nullable().optional(),
  invoiceNumber: z.string().trim().max(128).optional(),
  invoiceDate: z.string().trim().max(20).nullable().optional(),
  actNumber: z.string().trim().max(128).optional(),
  mainSheetPrice: z.number().min(0).max(1_000_000_000).optional(),
  extraGoodsQty: z.number().int().min(0).max(100_000).optional(),
  extraGoodsPrice: z.number().min(0).max(1_000_000_000).optional(),
  totalRub: z.number().min(0).max(1_000_000_000).optional(),
  paymentStatus: z.enum(["Оплачен", "Не оплачен"]).optional(),
  accountantNote: z.string().trim().max(4000).optional(),
  taxDt: z.number().min(-1e12).max(1e12).optional(),
  bktPaid: z.number().min(-1e12).max(1e12).optional(),
  bktUnpaid: z.number().min(-1e12).max(1e12).optional(),
  rebillLines: z.array(rebillLineSchema).max(50).optional(),
});

export async function PATCH(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const body = (await request.json().catch(() => null)) as { id?: string; data?: unknown } | null;
    if (!body?.id || !z.string().uuid().safeParse(body.id).success) return badRequest("Некорректный ID записи");

    const parsed = costRecordUpdateSchema.safeParse(body.data);
    if (!parsed.success) return badRequest("Проверьте поля расчёта стоимости");

    const { rebillLines, ...fields } = parsed.data;
    if (rebillLines) {
      const previous = await prisma.financeRebillLine.findMany({ where: { costRecordId: body.id }, select: { serviceName: true } });
      const previousNames = new Set(previous.map((l) => l.serviceName));
      await ensureServicesExist(rebillLines.filter((l) => !previousNames.has(l.serviceName)));
    }
    const nextData: Record<string, unknown> = { ...fields };

    const before = await prisma.financeCostRecord.findUnique({ where: { id: body.id }, select: { paymentStatus: true } });
    const hrPatch = await prisma.hrEmployee.findUnique({ where: { userId: user.id }, select: { position: true } });
    const pos = (hrPatch?.position ?? "").toLowerCase();
    const canSeeBkt = !pos || pos.includes("владелец") || pos.includes("руководитель");
    if (!canSeeBkt) {
      // restricted roles neither see nor overwrite BKT fields (the UI hides them too)
      delete nextData.bktPaid;
      delete nextData.bktUnpaid;
    }
    if (fields.stage !== undefined && fields.paymentStatus === undefined) {
      nextData.paymentStatus = fields.stage === "paid" ? "Оплачен" : "Не оплачен";
    } else if (fields.paymentStatus === "Оплачен") {
      nextData.stage = "paid";
    } else if (fields.paymentStatus === "Не оплачен") {
      const existing = await prisma.financeCostRecord.findUnique({ where: { id: body.id }, select: { stage: true, invoiceNumber: true, totalRub: true } });
      if (existing?.stage === "paid") {
        nextData.stage = (fields.invoiceNumber ?? existing.invoiceNumber) || (fields.totalRub ?? existing.totalRub ?? 0) > 0 ? "invoiced" : "declarant";
      } else if (existing?.stage === "declarant") {
        const inv = fields.invoiceNumber ?? existing.invoiceNumber;
        const total = fields.totalRub ?? existing.totalRub ?? 0;
        if ((inv && inv.trim().length > 0) || total > 0) nextData.stage = "invoiced";
      }
    }

    const resultingStatus = (nextData.paymentStatus as string | undefined) ?? before?.paymentStatus;
    if (before && resultingStatus === "Оплачен" && before.paymentStatus !== "Оплачен") nextData.paidAt = new Date();
    if (before && resultingStatus === "Не оплачен" && before.paymentStatus === "Оплачен") nextData.paidAt = null;

    const record = await prisma.$transaction(async (tx) => {
      if (rebillLines !== undefined) {
        await tx.financeRebillLine.deleteMany({ where: { costRecordId: body.id } });
      }
      return tx.financeCostRecord.update({
        where: { id: body.id },
        data: {
          ...nextData,
          ...(rebillLines !== undefined ? { rebillLines: { create: rebillLines.map((l) => ({ ...l, source: l.source || "manual" })) } } : {}),
        },
        include: { rebillLines: true },
      });
    });

    if (record.taskId) {
      const { backfillManualLinesToMarks, writeBackLineEdits } = await import("@/server/mark-sync");
      await writeBackLineEdits(record.id).catch(() => null);
      await backfillManualLinesToMarks(record.id).catch(() => null);
    }
    const fresh = await prisma.financeCostRecord.findUnique({ where: { id: record.id }, include: { rebillLines: true } });
    return NextResponse.json({ record: fresh ?? record });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить расчёт стоимости");
  }
}

export async function DELETE(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const body = (await request.json().catch(() => null)) as { id?: string } | null;
    if (!body?.id || !z.string().uuid().safeParse(body.id).success) return badRequest("Некорректный ID записи");

    await prisma.financeCostRecord.delete({ where: { id: body.id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить расчёт стоимости");
  }
}
