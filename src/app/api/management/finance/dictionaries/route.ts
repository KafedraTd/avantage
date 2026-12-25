import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireManagementAccess, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const personSchema = z.object({
  fullName: z.string().trim().max(255).default(""),
  position: z.string().trim().max(255).default(""),
  phone: z.string().trim().max(100).default(""),
  email: z.string().trim().max(255).default(""),
});

const counterpartySchema = z.object({
  name: z.string().trim().min(1).max(255),
  kind: z.enum(["ЮЛ", "ИП", "ФЛ"]).default("ЮЛ"),
  inn: z.string().trim().max(32).default(""),
  kpp: z.string().trim().max(32).default(""),
  ogrn: z.string().trim().max(20).default(""),
  address: z.string().trim().max(500).default(""),
  email: z.string().trim().max(255).default(""),
  regDate: z.string().trim().max(20).default(""),
  site: z.string().trim().max(255).default(""),
  color: z.string().trim().max(20).default(""),
  active: z.boolean().default(true),
  persons: z.array(personSchema).max(30).default([]),
  contacts: z.string().trim().max(2000).default(""),
  note: z.string().trim().max(2000).default(""),
});

function validateOgrn(data: { kind: string; ogrn: string }): string | null {
  if (!data.ogrn) return null;
  if (!/^\d+$/.test(data.ogrn)) return "ОГРН должен состоять только из цифр";
  if (data.kind === "ИП" && data.ogrn.length !== 15) return "ОГРНИП должен содержать 15 цифр";
  if (data.kind !== "ИП" && data.ogrn.length !== 13) return "ОГРН должен содержать 13 цифр";
  return null;
}

const contractSchema = z.object({
  executor: z.string().trim().max(255).default(""),
  customer: z.string().trim().max(255).default(""),
  customerInn: z.string().trim().max(32).default(""),
  customerKpp: z.string().trim().max(32).default(""),
  executorId: z.string().uuid().nullable().optional(),
  customerId: z.string().uuid().nullable().optional(),
  contractNumber: z.string().trim().max(128).default(""),
  customerRepresentative: z.string().trim().max(255).default(""),
  contractDate: z.string().trim().max(20).nullable().optional(),
  scanFileId: z.string().uuid().nullable().optional(),
  scanName: z.string().trim().max(255).nullable().optional(),
  rateDt: z.number().int().min(0).max(1_000_000_000).default(0),
  rateExtra: z.number().int().min(0).max(1_000_000_000).default(0),
  brokerProcessing: z.boolean().default(false),
  dtExpenses: z.number().int().min(0).max(1_000_000_000).default(0),
});

const serviceSchema = z.object({
  name: z.string().trim().min(1).max(255),
  price: z.number().min(0).max(1_000_000_000).default(0),
  note: z.string().trim().max(2000).default(""),
});

const executorSchema = z.object({
  name: z.string().trim().min(1).max(255),
  isDefault: z.boolean().default(false),
  note: z.string().trim().max(2000).default(""),
});

async function applySingleExecutorDefault(id: string, isDefault: boolean) {
  if (isDefault) {
    await prisma.financeExecutor.updateMany({ where: { id: { not: id } }, data: { isDefault: false } });
  }
}

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const [counterparties, contracts, services, executors] = await Promise.all([
      prisma.financeCounterparty.findMany({ orderBy: { name: "asc" } }),
      prisma.financeContract.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.financeService.findMany({ orderBy: { name: "asc" } }),
      prisma.financeExecutor.findMany({ orderBy: { name: "asc" } }),
    ]);

    return NextResponse.json({ counterparties, contracts, services, executors });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить справочники");
  }
}

export async function POST(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const body = (await request.json().catch(() => null)) as { kind?: string; data?: unknown } | null;
    if (!body?.kind) return badRequest("Укажите тип справочника");

    if (body.kind === "counterparty") {
      const parsed = counterpartySchema.safeParse(body.data);
      if (!parsed.success) return badRequest("Заполните наименование контрагента");
      const ogrnError = validateOgrn(parsed.data);
      if (ogrnError) return badRequest(ogrnError);
      const item = await prisma.financeCounterparty.create({ data: parsed.data });
      return NextResponse.json({ item }, { status: 201 });
    }
    if (body.kind === "contract") {
      const parsed = contractSchema.safeParse(body.data);
      if (!parsed.success) return badRequest("Проверьте поля договора");
      const data = { ...parsed.data };
      if (data.customerId) {
        const cp = await prisma.financeCounterparty.findUnique({ where: { id: data.customerId } });
        if (cp) {
          data.customer = cp.name;
          data.customerInn = cp.inn;
          data.customerKpp = cp.kpp;
        }
      }
      if (data.executorId) {
        const ex = await prisma.financeExecutor.findUnique({ where: { id: data.executorId } });
        if (ex) data.executor = ex.name;
      }
      const item = await prisma.financeContract.create({ data });
      return NextResponse.json({ item }, { status: 201 });
    }
    if (body.kind === "executor") {
      const parsed = executorSchema.safeParse(body.data);
      if (!parsed.success) return badRequest("Заполните наименование исполнителя");
      const item = await prisma.financeExecutor.create({ data: parsed.data });
      await applySingleExecutorDefault(item.id, parsed.data.isDefault);
      const fresh = await prisma.financeExecutor.findUnique({ where: { id: item.id } });
      return NextResponse.json({ item: fresh }, { status: 201 });
    }
    if (body.kind === "service") {
      const parsed = serviceSchema.safeParse(body.data);
      if (!parsed.success) return badRequest("Заполните наименование услуги");
      const item = await prisma.financeService.create({ data: parsed.data });
      return NextResponse.json({ item }, { status: 201 });
    }
    return badRequest("Неизвестный справочник");
  } catch (error) {
    return errorResponse(error, "Не удалось создать запись справочника");
  }
}

export async function PATCH(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const body = (await request.json().catch(() => null)) as { kind?: string; id?: string; data?: unknown } | null;
    if (!body?.kind || !body.id || !z.string().uuid().safeParse(body.id).success) return badRequest("Некорректные параметры");

    if (body.kind === "counterparty") {
      const parsed = z.object({
        name: z.string().trim().min(1).max(255).optional(),
        inn: z.string().trim().max(32).optional(),
        kpp: z.string().trim().max(32).optional(),
        kind: z.enum(["ЮЛ", "ИП", "ФЛ"]).optional(),
        ogrn: z.string().trim().max(20).optional(),
        address: z.string().trim().max(500).optional(),
        email: z.string().trim().max(255).optional(),
        regDate: z.string().trim().max(20).optional(),
        site: z.string().trim().max(255).optional(),
        color: z.string().trim().max(20).optional(),
        active: z.boolean().optional(),
        persons: z.array(personSchema).max(30).optional(),
        contacts: z.string().trim().max(2000).optional(),
        note: z.string().trim().max(2000).optional(),
      }).safeParse(body.data);
      if (!parsed.success) return badRequest("Проверьте поля контрагента");
      const existing = await prisma.financeCounterparty.findUnique({ where: { id: body.id } });
      if (!existing) return badRequest("Контрагент не найден", 404);
      const ogrnError = validateOgrn({
        kind: parsed.data.kind ?? existing.kind,
        ogrn: parsed.data.ogrn ?? existing.ogrn,
      });
      if (ogrnError) return badRequest(ogrnError);
      const item = await prisma.financeCounterparty.update({ where: { id: body.id }, data: parsed.data });
      return NextResponse.json({ item });
    }
    if (body.kind === "contract") {
      const parsed = z.object({
        executor: z.string().trim().max(255).optional(),
        customer: z.string().trim().max(255).optional(),
        customerInn: z.string().trim().max(32).optional(),
        customerKpp: z.string().trim().max(32).optional(),
        executorId: z.string().uuid().nullable().optional(),
        customerId: z.string().uuid().nullable().optional(),
        contractNumber: z.string().trim().max(128).optional(),
        customerRepresentative: z.string().trim().max(255).optional(),
        contractDate: z.string().trim().max(20).nullable().optional(),
        scanFileId: z.string().uuid().nullable().optional(),
        scanName: z.string().trim().max(255).nullable().optional(),
        rateDt: z.number().int().min(0).max(1_000_000_000).optional(),
        rateExtra: z.number().int().min(0).max(1_000_000_000).optional(),
        brokerProcessing: z.boolean().optional(),
        dtExpenses: z.number().int().min(0).max(1_000_000_000).optional(),
      }).safeParse(body.data);
      if (!parsed.success) return badRequest("Проверьте поля договора");
      const data = { ...parsed.data };
      if (data.customerId) {
        const cp = await prisma.financeCounterparty.findUnique({ where: { id: data.customerId } });
        if (cp) {
          data.customer = cp.name;
          data.customerInn = cp.inn;
          data.customerKpp = cp.kpp;
        }
      }
      if (data.executorId) {
        const ex = await prisma.financeExecutor.findUnique({ where: { id: data.executorId } });
        if (ex) data.executor = ex.name;
      }
      const item = await prisma.financeContract.update({ where: { id: body.id }, data });
      return NextResponse.json({ item });
    }
    if (body.kind === "executor") {
      const parsed = z.object({
        name: z.string().trim().min(1).max(255).optional(),
        isDefault: z.boolean().optional(),
        note: z.string().trim().max(2000).optional(),
      }).safeParse(body.data);
      if (!parsed.success) return badRequest("Проверьте поля исполнителя");
      const item = await prisma.financeExecutor.update({ where: { id: body.id }, data: parsed.data });
      await applySingleExecutorDefault(item.id, parsed.data.isDefault === true);
      const fresh = await prisma.financeExecutor.findUnique({ where: { id: item.id } });
      return NextResponse.json({ item: fresh });
    }
    if (body.kind === "service") {
      const parsed = z.object({
        name: z.string().trim().min(1).max(255).optional(),
        price: z.number().min(0).max(1_000_000_000).optional(),
        note: z.string().trim().max(2000).optional(),
      }).safeParse(body.data);
      if (!parsed.success) return badRequest("Проверьте поля услуги");
      const item = await prisma.financeService.update({ where: { id: body.id }, data: parsed.data });
      return NextResponse.json({ item });
    }
    return badRequest("Неизвестный справочник");
  } catch (error) {
    return errorResponse(error, "Не удалось обновить запись справочника");
  }
}

export async function DELETE(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const body = (await request.json().catch(() => null)) as { kind?: string; id?: string } | null;
    if (!body?.kind || !body.id || !z.string().uuid().safeParse(body.id).success) return badRequest("Некорректные параметры");

    if (body.kind === "counterparty") await prisma.financeCounterparty.delete({ where: { id: body.id } });
    else if (body.kind === "contract") await prisma.financeContract.delete({ where: { id: body.id } });
    else if (body.kind === "service") await prisma.financeService.delete({ where: { id: body.id } });
    else if (body.kind === "executor") await prisma.financeExecutor.delete({ where: { id: body.id } });
    else return badRequest("Неизвестный справочник");

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить запись справочника");
  }
}
