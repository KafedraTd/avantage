import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireManagementAccess, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rebillLineSchema = z.object({
  serviceName: z.string().trim().max(255).default(""),
  source: z.string().trim().max(30).default(""),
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
  actNumber: z.string().trim().max(128).default(""),
  mainSheetPrice: z.number().int().min(0).max(1_000_000_000).default(0),
  extraGoodsQty: z.number().int().min(0).max(100_000).default(0),
  extraGoodsPrice: z.number().int().min(0).max(1_000_000_000).default(0),
  totalRub: z.number().int().min(0).max(1_000_000_000).default(0),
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
    const taskIds = [...new Set(records.map((record) => record.taskId).filter((id): id is string => Boolean(id)))];
    const marks = taskIds.length ? await prisma.taskMilestoneMark.findMany({
      where: { taskId: { in: taskIds }, cost: { gt: 0 } },
      orderBy: { createdAt: "asc" },
    }) : [];
    const marksByTask = new Map<string, typeof marks>();
    for (const mark of marks) {
      const list = marksByTask.get(mark.taskId) ?? [];
      list.push(mark);
      marksByTask.set(mark.taskId, list);
    }
    // task-level costs (no DT binding) split evenly across the task's declaration records
    const recordCountByTask = new Map<string, number>();
    for (const record of records) {
      if (record.taskId) recordCountByTask.set(record.taskId, (recordCountByTask.get(record.taskId) ?? 0) + 1);
    }
    const recordDtNumbers = new Map<string, Set<string>>();
    for (const record of records) {
      if (!record.taskId) continue;
      const set = recordDtNumbers.get(record.taskId) ?? new Set<string>();
      if (record.dtNumber.trim()) set.add(record.dtNumber.trim());
      recordDtNumbers.set(record.taskId, set);
    }
    function marksForRecord(record: (typeof records)[number]) {
      if (!record.taskId) return [];
      const all = marksByTask.get(record.taskId) ?? [];
      const knownDts = recordDtNumbers.get(record.taskId) ?? new Set<string>();
      const shareCount = Math.max(1, recordCountByTask.get(record.taskId) ?? 1);
      const ownDt = record.dtNumber.trim();
      const result: { id: string; title: string; listKind: string; listName: string; dtNumber: string; cost: number; shared: boolean; createdAt: Date }[] = [];
      for (const mark of all) {
        const kopecks = Number(mark.cost);
        const bound = mark.dtNumber.trim();
        if (bound && bound === ownDt) {
          result.push({ id: mark.id, title: mark.title, listKind: mark.listKind, listName: mark.listName, dtNumber: bound, cost: kopecks / 100, shared: false, createdAt: mark.createdAt });
        } else if (!bound || !knownDts.has(bound)) {
          // unbound (or bound to a since-removed DT) — split evenly across the task's records
          result.push({ id: mark.id, title: mark.title, listKind: mark.listKind, listName: mark.listName, dtNumber: "", cost: kopecks / 100 / shareCount, shared: shareCount > 1, createdAt: mark.createdAt });
        }
      }
      return result;
    }
    return NextResponse.json({
      records: records.map((record) => ({
        ...record,
        taskMarks: marksForRecord(record),
      })),
    });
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
    return NextResponse.json({ record }, { status: 201 });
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
  actNumber: z.string().trim().max(128).optional(),
  mainSheetPrice: z.number().int().min(0).max(1_000_000_000).optional(),
  extraGoodsQty: z.number().int().min(0).max(100_000).optional(),
  extraGoodsPrice: z.number().int().min(0).max(1_000_000_000).optional(),
  totalRub: z.number().int().min(0).max(1_000_000_000).optional(),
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

    return NextResponse.json({ record });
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
