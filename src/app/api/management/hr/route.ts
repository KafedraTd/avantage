import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireManagementAccess, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const employeeSchema = z.object({
  fullName: z.string().trim().min(1).max(255),
  position: z.string().trim().max(128).default(""),
  contacts: z.string().trim().max(2000).default(""),
  note: z.string().trim().max(2000).default(""),
});

const vacationSchema = z.object({
  employeeId: z.string().uuid(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kind: z.string().trim().min(1).max(60).default("Ежегодный"),
  status: z.enum(["Запланирован", "Согласован", "В отпуске", "Завершён", "Отменён"]).default("Запланирован"),
  note: z.string().trim().max(2000).default(""),
}).refine((v) => v.startDate <= v.endDate, { message: "Дата окончания раньше даты начала" });

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const [employees, vacations] = await Promise.all([
      prisma.hrEmployee.findMany({ orderBy: { fullName: "asc" } }),
      prisma.hrVacation.findMany({
        include: { employee: { select: { fullName: true, position: true } } },
        orderBy: { startDate: "asc" },
      }),
    ]);

    return NextResponse.json({
      employees,
      vacations: vacations.map((v) => ({
        id: v.id,
        employeeId: v.employeeId,
        employeeName: v.employee.fullName,
        employeePosition: v.employee.position,
        startDate: v.startDate,
        endDate: v.endDate,
        kind: v.kind,
        status: v.status,
        note: v.note,
        createdAt: v.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить данные кадров");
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
    if (!body?.kind) return badRequest("Укажите тип записи");

    if (body.kind === "employee") {
      const parsed = employeeSchema.safeParse(body.data);
      if (!parsed.success) return badRequest("Заполните ФИО сотрудника");
      const item = await prisma.hrEmployee.create({ data: parsed.data });
      return NextResponse.json({ item }, { status: 201 });
    }
    if (body.kind === "vacation") {
      const parsed = vacationSchema.safeParse(body.data);
      if (!parsed.success) return badRequest("Проверьте даты и сотрудника для отпуска");
      const item = await prisma.hrVacation.create({
        data: parsed.data,
        include: { employee: { select: { fullName: true, position: true } } },
      });
      return NextResponse.json({
        item: {
          ...item,
          employeeName: item.employee.fullName,
          employeePosition: item.employee.position,
        },
      }, { status: 201 });
    }
    return badRequest("Неизвестный тип записи");
  } catch (error) {
    return errorResponse(error, "Не удалось создать запись");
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

    if (body.kind === "employee") {
      const parsed = z.object({
        fullName: z.string().trim().min(1).max(255).optional(),
        position: z.string().trim().max(128).optional(),
        contacts: z.string().trim().max(2000).optional(),
        note: z.string().trim().max(2000).optional(),
      }).safeParse(body.data);
      if (!parsed.success) return badRequest("Проверьте поля сотрудника");
      const item = await prisma.hrEmployee.update({ where: { id: body.id }, data: parsed.data });
      return NextResponse.json({ item });
    }
    if (body.kind === "vacation") {
      const partialSchema = z.object({
        employeeId: z.string().uuid().optional(),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        kind: z.string().trim().min(1).max(60).optional(),
        status: z.enum(["Запланирован", "Согласован", "В отпуске", "Завершён", "Отменён"]).optional(),
        note: z.string().trim().max(2000).optional(),
      });
      const parsed = partialSchema.safeParse(body.data);
      if (!parsed.success) return badRequest("Проверьте поля отпуска");
      if (parsed.data.startDate && parsed.data.endDate && parsed.data.startDate > parsed.data.endDate) {
        return badRequest("Дата окончания раньше даты начала");
      }
      const item = await prisma.hrVacation.update({
        where: { id: body.id },
        data: parsed.data,
        include: { employee: { select: { fullName: true, position: true } } },
      });
      return NextResponse.json({
        item: {
          ...item,
          employeeName: item.employee.fullName,
          employeePosition: item.employee.position,
        },
      });
    }
    return badRequest("Неизвестный тип записи");
  } catch (error) {
    return errorResponse(error, "Не удалось обновить запись");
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

    if (body.kind === "employee") await prisma.hrEmployee.delete({ where: { id: body.id } });
    else if (body.kind === "vacation") await prisma.hrVacation.delete({ where: { id: body.id } });
    else return badRequest("Неизвестный тип записи");

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось удалить запись");
  }
}
