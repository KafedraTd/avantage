import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireManagementAccess, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

const money = z.number().int().min(0).max(100000000000);
const rowSchema = z.object({
  executor: z.string().trim().max(255).default(""),
  employeeId: z.string().uuid().nullable().optional(),
  employeeName: z.string().trim().min(1).max(255),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  advancePaid: money.default(0),
  advancePaidDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  advanceAccrued: money.default(0),
  advanceTax: money.default(0),
  salaryPaid: money.default(0),
  salaryPaidDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  salaryAccrued: money.default(0),
  salaryTax: money.default(0),
  note: z.string().trim().max(2000).default(""),
});

function serialize(row: {
  id: string; executor: string; employeeId: string | null; employeeName: string; month: number; year: number;
  advancePaid: bigint; advancePaidDate: string | null; advanceAccrued: bigint; advanceTax: bigint;
  salaryPaid: bigint; salaryPaidDate: string | null; salaryAccrued: bigint; salaryTax: bigint; note: string;
}) {
  return {
    id: row.id,
    executor: row.executor,
    employeeId: row.employeeId,
    employeeName: row.employeeName,
    month: row.month,
    year: row.year,
    advancePaid: Number(row.advancePaid),
    advancePaidDate: row.advancePaidDate,
    advanceAccrued: Number(row.advanceAccrued),
    advanceTax: Number(row.advanceTax),
    salaryPaid: Number(row.salaryPaid),
    salaryPaidDate: row.salaryPaidDate,
    salaryAccrued: Number(row.salaryAccrued),
    salaryTax: Number(row.salaryTax),
    totalPaid: Number(row.advancePaid) + Number(row.salaryPaid),
    note: row.note,
  };
}

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);
    const rows = await prisma.financePayroll.findMany({ orderBy: [{ year: "desc" }, { month: "desc" }, { employeeName: "asc" }], take: 2000 });
    return NextResponse.json({ rows: rows.map(serialize) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить зарплату");
  }
}

export async function POST(request: Request) {
  try {
    const csrf = rejectCrossSiteRequest(request);
    if (csrf) return csrf;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);
    const parsed = rowSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректные данные");
    const row = await prisma.financePayroll.create({ data: { ...parsed.data, employeeId: parsed.data.employeeId ?? null, advancePaidDate: parsed.data.advancePaidDate ?? null, salaryPaidDate: parsed.data.salaryPaidDate ?? null } });
    return NextResponse.json({ row: serialize(row) });
  } catch (error) {
    return errorResponse(error, "Не удалось создать запись");
  }
}

export async function PATCH(request: Request) {
  try {
    const csrf = rejectCrossSiteRequest(request);
    if (csrf) return csrf;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);
    const body = await request.json().catch(() => null) as { id?: string; data?: unknown } | null;
    const parsed = rowSchema.partial().safeParse(body?.data);
    if (!body?.id || !parsed.success) return badRequest("Некорректные данные");
    const row = await prisma.financePayroll.update({ where: { id: body.id }, data: parsed.data }).catch(() => null);
    if (!row) return badRequest("Запись не найдена", 404);
    return NextResponse.json({ row: serialize(row) });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить запись");
  }
}

export async function DELETE(request: Request) {
  try {
    const csrf = rejectCrossSiteRequest(request);
    if (csrf) return csrf;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);
    const id = new URL(request.url).searchParams.get("id") ?? "";
    if (!id) return badRequest("Некорректные данные");
    await prisma.financePayroll.delete({ where: { id } }).catch(() => null);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить запись");
  }
}
