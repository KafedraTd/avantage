import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireManagementAccess, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { joinFullName, shortName, splitFullName } from "@/server/names";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const nameFields = {
  lastName: z.string().trim().max(100).default(""),
  firstName: z.string().trim().max(100).default(""),
  middleName: z.string().trim().max(100).default(""),
};

const employeeSchema = z.object({
  ...nameFields,
  position: z.string().trim().max(128).default(""),
  department: z.string().trim().max(128).default(""),
  hrRole: z.string().trim().max(128).default(""),
  phone: z.string().trim().max(1000).default(""),
  email: z.string().trim().max(255).default(""),
  note: z.string().trim().max(2000).default(""),
}).refine((v) => v.lastName || v.firstName, { message: "Укажите фамилию или имя" });

function withDerivedName<T extends { lastName: string; firstName: string; middleName: string }>(data: T) {
  return { ...data, fullName: joinFullName(data) };
}

function serializeEmployee<E extends { lastName: string; firstName: string; fullName: string }>(e: E) {
  return { ...e, shortName: shortName(e) };
}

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

    const [employees, vacations, members] = await Promise.all([
      prisma.hrEmployee.findMany({ orderBy: { fullName: "asc" } }),
      prisma.hrVacation.findMany({
        include: { employee: { select: { fullName: true, lastName: true, firstName: true, position: true } } },
        orderBy: { startDate: "asc" },
      }),
      prisma.projectMember.findMany({
        include: { user: { select: { id: true, fullName: true, email: true } } },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    // Aggregate directories across all projects
    const projects = await prisma.project.findMany({
      select: { positionOptions: true, departmentOptions: true, roleOptions: true },
    });
    const merge = (lists: string[][]) => [...new Set(lists.flat().filter(Boolean))].sort();
    const directory = {
      positions: merge(projects.map((p) => p.positionOptions)),
      departments: merge(projects.map((p) => p.departmentOptions)),
      roles: merge(projects.map((p) => p.roleOptions)),
    };

    const companyMembers = await prisma.companyMember.findMany({ select: { userId: true, role: true } });
    const roleByUserId = new Map(companyMembers.map((cm) => [cm.userId, cm.role]));
    const requesterRole = roleByUserId.get(user.id) ?? "member";

    // HR photos are visible only to Владелец/Руководитель — strip photoPath for everyone else
    const requesterEmployee = employees.find((e) => e.userId === user.id);
    const requesterPosition = (requesterEmployee?.position ?? "").toLowerCase();
    const photoPrivileged = requesterRole === "owner" || requesterPosition.includes("владелец") || requesterPosition.includes("руководитель");
    const visibleEmployees = photoPrivileged ? employees : employees.map((e) => ({ ...e, photoPath: null }));

    // CRM users not yet having an employee card
    const linkedUserIds = new Set(employees.filter((e) => e.userId).map((e) => e.userId as string));
    const unlinkedUsers = [...new Map(members.map((m) => [m.user.id, m.user])).values()]
      .filter((u) => !linkedUserIds.has(u.id))
      .map((u) => ({ id: u.id, fullName: u.fullName || u.email, email: u.email }));

    return NextResponse.json({
      employees: visibleEmployees.map((e) => serializeEmployee({ ...e, companyRole: e.userId ? (roleByUserId.get(e.userId) ?? null) : null })),
      requesterRole,
      directory,
      unlinkedUsers,
      vacations: vacations.map((v) => ({
        id: v.id,
        employeeId: v.employeeId,
        employeeName: shortName(v.employee),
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
      if (!parsed.success) return badRequest("Заполните фамилию и имя сотрудника");
      const item = await prisma.hrEmployee.create({ data: withDerivedName(parsed.data) });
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
        lastName: z.string().trim().max(100).optional(),
        firstName: z.string().trim().max(100).optional(),
        middleName: z.string().trim().max(100).optional(),
        position: z.string().trim().max(128).optional(),
        department: z.string().trim().max(128).optional(),
        hrRole: z.string().trim().max(128).optional(),
        phone: z.string().trim().max(1000).optional(),
        email: z.string().trim().max(255).optional(),
        note: z.string().trim().max(2000).optional(),
        userId: z.string().uuid().nullable().optional(),
      }).safeParse(body.data);
      if (!parsed.success) return badRequest("Проверьте поля сотрудника");
      const { userId, ...fields } = parsed.data;
      if (fields.department !== undefined && !fields.department) fields.department = "Основной отдел";
      const before = await prisma.hrEmployee.findUnique({ where: { id: body.id } });
      if (!before) return badRequest("Сотрудник не найден", 404);
      const nameTouched = fields.lastName !== undefined || fields.firstName !== undefined || fields.middleName !== undefined;
      const fullName = nameTouched
        ? joinFullName({
            lastName: fields.lastName ?? before.lastName,
            firstName: fields.firstName ?? before.firstName,
            middleName: fields.middleName ?? before.middleName,
          })
        : before.fullName;
      const item = await prisma.hrEmployee.update({
        where: { id: body.id },
        data: { ...fields, fullName, ...(userId !== undefined ? { userId } : {}) },
      });

      // Sync only fields that actually changed (including deliberate clears) back to project memberships
      if (item.userId) {
        const memberPatch: Record<string, string> = {};
        if (fields.position !== undefined && fields.position !== before.position) memberPatch.position = fields.position;
        if (fields.department !== undefined && fields.department !== before.department) memberPatch.department = fields.department || "Основной отдел";
        if (fields.hrRole !== undefined && fields.hrRole !== before.hrRole) memberPatch.hrRole = fields.hrRole;
        if (Object.keys(memberPatch).length) {
          await prisma.projectMember.updateMany({ where: { userId: item.userId }, data: memberPatch });
          const memberships = await prisma.projectMember.findMany({ where: { userId: item.userId }, select: { projectId: true } });
          for (const m of memberships) {
            const project = await prisma.project.findUnique({
              where: { id: m.projectId },
              select: { departmentOptions: true, positionOptions: true, roleOptions: true },
            });
            if (!project) continue;
            const next: Record<string, string[]> = {};
            if (fields.position && !project.positionOptions.includes(fields.position)) next.positionOptions = [...project.positionOptions, fields.position].sort();
            if (fields.department && !project.departmentOptions.includes(fields.department)) next.departmentOptions = [...project.departmentOptions, fields.department].sort();
            if (fields.hrRole && !project.roleOptions.includes(fields.hrRole)) next.roleOptions = [...project.roleOptions, fields.hrRole].sort();
            if (Object.keys(next).length) {
              await prisma.project.update({ where: { id: m.projectId }, data: next });
            }
          }
        }
      }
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
        include: { employee: { select: { fullName: true, lastName: true, firstName: true, position: true } } },
      });
      return NextResponse.json({
        item: {
          ...item,
          employeeName: shortName(item.employee),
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
