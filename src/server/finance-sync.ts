import { normalizeCustomsDeclarations } from "@/lib/types";
import { prisma } from "@/server/prisma";

function formatDtNumber(item: { officeCode: string; date: string; number: string }): string {
  return `${item.officeCode}/${item.date}/${item.number}`;
}

/**
 * Propagates a task's customer and per-DT services into its linked finance cost records.
 * Adds missing rebill lines (service cost as вх. сумма) and fills an empty «Заказчик».
 * Lines are never removed automatically — deletion stays manual in the finance card.
 */
export async function syncTaskToFinance(taskId: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { customsDeclaration: true, customerName: true },
  });
  if (!task) return;
  const declarations = normalizeCustomsDeclarations(task.customsDeclaration as never);

  if (task.customerName) {
    await prisma.financeCostRecord.updateMany({
      where: { taskId, customer: "" },
      data: { customer: task.customerName },
    });
  }

  // auto-register new service names in the directory
  const names = [...new Set(declarations.flatMap((d) => (d.services ?? []).map((sv) => sv.name.trim())).filter(Boolean))];
  if (names.length) {
    const known = new Set((await prisma.financeService.findMany({ where: { name: { in: names } }, select: { name: true } })).map((e) => e.name));
    const missing = names.filter((n) => !known.has(n));
    if (missing.length) await prisma.financeService.createMany({ data: missing.map((name) => ({ name })) });
  }

  if (!declarations.length) return;
  const records = await prisma.financeCostRecord.findMany({
    where: { taskId },
    include: { rebillLines: { select: { serviceName: true, incomingAmount: true } } },
  });
  if (!records.length) return;

  for (const decl of declarations) {
    const services = decl.services ?? [];
    if (!services.length) continue;
    const dtNumber = formatDtNumber(decl);
    for (const record of records.filter((r) => r.dtNumber.trim() === dtNumber)) {
      const existing = new Set(record.rebillLines.map((l) => `${l.serviceName}::${l.incomingAmount}`));
      const toAdd = services.filter((s) => !existing.has(`${s.name}::${s.cost}`));
      if (toAdd.length) {
        await prisma.financeRebillLine.createMany({
          data: toAdd.map((s) => ({
            costRecordId: record.id,
            serviceName: s.name,
            incomingAmount: s.cost,
            paymentStatus: "Не оплачен",
          })),
        });
      }
    }
  }
}
