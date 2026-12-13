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

    for (const task of tasks) {
      const declarations = normalizeCustomsDeclarations(task.customsDeclaration as never);
      if (!declarations.length) continue;
      const declarantName = task.assignees[0]?.user?.fullName ?? "";
      for (const decl of declarations) {
        const dtNumber = formatDtNumber(decl);
        const key = `${task.id}::${dtNumber}`;
        if (existingKeys.has(key)) continue;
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
    }

    return NextResponse.json({ imported: toCreate.length });
  } catch (error) {
    return errorResponse(error, "Не удалось синхронизировать ДТ из задач");
  }
}
