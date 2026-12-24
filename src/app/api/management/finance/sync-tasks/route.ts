import { NextResponse } from "next/server";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireManagementAccess, requireUser } from "@/server/api";
import { normalizeCustomsDeclarations } from "@/lib/types";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function formatDtNumber(item: { officeCode: string; date: string; number: string }): string {
  return `${item.officeCode}/${item.date}/${item.number}`;
}

function parseDtDate(ddmmyy: string): string | null {
  if (!/^\d{6}$/.test(ddmmyy)) return null;
  const dd = ddmmyy.slice(0, 2);
  const mm = ddmmyy.slice(2, 4);
  const yy = ddmmyy.slice(4, 6);
  return `20${yy}-${mm}-${dd}`;
}

export async function POST(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const memberships = await prisma.projectMember.findMany({ where: { userId: user.id }, select: { projectId: true } });
    const projectIds = memberships.map((m) => m.projectId);
    if (!projectIds.length) return NextResponse.json({ imported: 0 });

    const tasks = await prisma.task.findMany({
      where: {
        projectId: { in: projectIds },
        archivedAt: null,
      },
      select: {
        id: true,
        projectId: true,
        title: true,
        customsDeclaration: true,
        customerName: true,
        assignees: { include: { user: { select: { fullName: true } } }, take: 1 },
      },
      take: 500,
    });

    const existing = await prisma.financeCostRecord.findMany({
      select: { taskId: true, dtNumber: true },
    });
    const existingKeys = new Set(existing.map((e) => `${e.taskId ?? ""}::${e.dtNumber.trim()}`));

    const toCreate: {
      stage: string;
      taskId: string;
      projectId: string;
      authorId: string;
      dtNumber: string;
      dtIssueDate: string | null;
      goodsCount: number;
      declarantName: string;
      declarantNote: string;
      customer: string;
    }[] = [];

    // a non-empty DT number is a globally unique declaration identifier:
    // never create a second record for it, adopt orphan manual records instead
    const adoptableByDt = new Map<string, { taskId: string | null }>();
    for (const record of existing) {
      const dt = record.dtNumber.trim();
      if (!dt) continue;
      const prev = adoptableByDt.get(dt);
      if (!prev || (!prev.taskId && record.taskId)) adoptableByDt.set(dt, { taskId: record.taskId });
    }

    for (const task of tasks) {
      const declarations = normalizeCustomsDeclarations(task.customsDeclaration as never);
      if (!declarations.length) continue;
      const declarantName = task.assignees[0]?.user?.fullName ?? "";
      for (const decl of declarations) {
        const dtNumber = formatDtNumber(decl);
        const key = `${task.id}::${dtNumber}`;
        if (existingKeys.has(key)) continue;
        const existingForDt = adoptableByDt.get(dtNumber);
        if (existingForDt) {
          if (!existingForDt.taskId) {
            await prisma.financeCostRecord.updateMany({ where: { dtNumber, taskId: null }, data: { taskId: task.id, projectId: task.projectId } });
            existingForDt.taskId = task.id;
          }
          existingKeys.add(key);
          continue;
        }
        adoptableByDt.set(dtNumber, { taskId: task.id });
        existingKeys.add(key);
        toCreate.push({
          stage: "declarant",
          taskId: task.id,
          projectId: task.projectId,
          authorId: user.id,
          dtNumber,
          dtIssueDate: parseDtDate(decl.date),
          goodsCount: decl.goodsCount ?? 1,
          declarantName,
          declarantNote: `Из задачи: ${task.title}`,
          customer: task.customerName ?? "",
        });
      }
    }

    if (toCreate.length) {
      await prisma.financeCostRecord.createMany({ data: toCreate });
      // attach rebill lines from declaration services to the freshly created records
      const created = await prisma.financeCostRecord.findMany({
        where: { taskId: { in: [...new Set(toCreate.map((r) => r.taskId))] } },
        select: { id: true, taskId: true, dtNumber: true },
      });
      const lineRows: { costRecordId: string; serviceName: string; incomingAmount: number; paymentStatus: string; source: string }[] = [];
      for (const task of tasks) {
        for (const decl of normalizeCustomsDeclarations(task.customsDeclaration as never)) {
          const record = created.find((r) => r.taskId === task.id && r.dtNumber.trim() === formatDtNumber(decl));
          if (!record) continue;
          for (const svc of decl.services ?? []) {
            if (svc.name.trim()) lineRows.push({ costRecordId: record.id, serviceName: svc.name.trim(), incomingAmount: svc.cost, paymentStatus: "Не оплачен", source: "task" });
          }
        }
      }
      if (lineRows.length) await prisma.financeRebillLine.createMany({ data: lineRows });
      // register new service names in the directory
      const names = [...new Set(lineRows.map((l) => l.serviceName))];
      if (names.length) {
        const known = new Set((await prisma.financeService.findMany({ where: { name: { in: names } }, select: { name: true } })).map((e) => e.name));
        const missing = names.filter((n) => !known.has(n));
        if (missing.length) await prisma.financeService.createMany({ data: missing.map((name) => ({ name })) });
      }
    }

    return NextResponse.json({ imported: toCreate.length });
  } catch (error) {
    return errorResponse(error, "Не удалось синхронизировать ДТ из задач");
  }
}
