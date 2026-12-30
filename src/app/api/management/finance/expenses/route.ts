import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireManagementAccess, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

const rowSchema = z.object({
  amount: z.number().int().min(0).max(100000000000),
  category: z.string().trim().min(1).max(255),
  invoice: z.string().trim().max(255).default(""),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  supplier: z.string().trim().max(255).default(""),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  paymentMethod: z.enum(["безналичный", "наличный"]).default("безналичный"),
  note: z.string().trim().max(2000).default(""),
});

function serialize(row: { id: string; amount: bigint; category: string; invoice: string; invoiceDate: string | null; supplier: string; dueDate: string | null; paymentDate: string | null; paymentMethod: string; note: string }) {
  return {
    id: row.id,
    amount: Number(row.amount),
    category: row.category,
    invoice: row.invoice,
    invoiceDate: row.invoiceDate,
    supplier: row.supplier,
    dueDate: row.dueDate,
    paymentDate: row.paymentDate,
    paymentMethod: row.paymentMethod,
    note: row.note,
  };
}

async function isAccountant(userId: string): Promise<boolean> {
  const hr = await prisma.hrEmployee.findUnique({ where: { userId }, select: { position: true } });
  return (hr?.position ?? "").toLowerCase().includes("бухгалтер");
}

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);
    const accountant = await isAccountant(user.id);
    // accountants never see cash payments — cash flows are outside their responsibilities
    const rows = await prisma.financeExpense.findMany({
      where: accountant ? { paymentMethod: { not: "наличный" } } : {},
      orderBy: [{ createdAt: "desc" }],
      take: 2000,
    });
    return NextResponse.json({ rows: rows.map(serialize), accountant });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить расходы");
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
    if (parsed.data.paymentMethod === "наличный" && await isAccountant(user.id)) return badRequest("Бухгалтер не может создавать наличные платежи", 403);
    const row = await prisma.financeExpense.create({ data: { ...parsed.data, dueDate: parsed.data.dueDate ?? null, paymentDate: parsed.data.paymentDate ?? null, invoiceDate: parsed.data.invoiceDate ?? null } });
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
    if (parsed.data.paymentMethod === "наличный" && await isAccountant(user.id)) return badRequest("Бухгалтер не может выбирать наличный способ оплаты", 403);
    const row = await prisma.financeExpense.update({ where: { id: body.id }, data: parsed.data }).catch(() => null);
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
    await prisma.financeExpense.delete({ where: { id } }).catch(() => null);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить запись");
  }
}
