import { normalizeCustomsDeclarations } from "@/lib/types";
import { prisma } from "@/server/prisma";

function formatDtNumber(item: { officeCode: string; date: string; number: string }): string {
  return `${item.officeCode}/${item.date}/${item.number}`;
}

/**
 * Propagates a task's customer and per-DT services into its linked finance cost records.
 * Task-derived lines carry source="task": exact matches are kept, missing ones added,
 * stale ones (corrected or removed on the declaration) deleted. Manual lines (source="")
 * are never touched. Paid records are skipped entirely. Services of duplicate declaration
 * numbers are merged before reconciling so they cannot erase each other.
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
      where: { taskId, customer: "", stage: { not: "paid" } },
      data: { customer: task.customerName },
    });
  }

  if (!declarations.length) return;

  const names = [...new Set(declarations.flatMap((d) => (d.services ?? []).map((sv) => sv.name.trim())).filter(Boolean))];
  if (names.length) {
    const known = new Set((await prisma.financeService.findMany({ where: { name: { in: names } }, select: { name: true } })).map((e) => e.name));
    const missing = names.filter((n) => !known.has(n));
    if (missing.length) await prisma.financeService.createMany({ data: missing.map((name) => ({ name })) });
  }

  // merge services of duplicate declaration numbers
  const servicesByDt = new Map<string, Map<string, number>>();
  for (const decl of declarations) {
    const dtNumber = formatDtNumber(decl);
    const merged = servicesByDt.get(dtNumber) ?? new Map<string, number>();
    for (const svc of decl.services ?? []) {
      if (!svc.name.trim()) continue;
      merged.set(`${svc.name.trim()}::${svc.cost}`, svc.cost);
    }
    servicesByDt.set(dtNumber, merged);
  }

  const records = await prisma.financeCostRecord.findMany({
    where: { taskId, stage: { not: "paid" } },
    include: { rebillLines: true },
  });
  if (!records.length) return;

  for (const [dtNumber, mergedServices] of servicesByDt) {
    for (const record of records.filter((r) => r.dtNumber.trim() === dtNumber)) {
      const autoLines = record.rebillLines.filter((l) => l.source === "task");
      const stale = autoLines.filter((l) => !mergedServices.has(`${l.serviceName}::${l.incomingAmount}`));
      if (stale.length) {
        await prisma.financeRebillLine.deleteMany({ where: { id: { in: stale.map((l) => l.id) } } });
      }
      const surviving = new Set([
        ...autoLines.filter((l) => !stale.some((st) => st.id === l.id)).map((l) => `${l.serviceName}::${l.incomingAmount}`),
        // manual lines with the same name+cost also satisfy the requirement
        ...record.rebillLines.filter((l) => l.source !== "task").map((l) => `${l.serviceName}::${l.incomingAmount}`),
      ]);
      const toAdd = [...mergedServices.keys()]
        .map((key) => ({ name: key.split("::")[0], cost: mergedServices.get(key) ?? 0 }))
        .filter((s) => !surviving.has(`${s.name}::${s.cost}`));
      if (toAdd.length) {
        await prisma.financeRebillLine.createMany({
          data: toAdd.map((s) => ({
            costRecordId: record.id,
            serviceName: s.name,
            incomingAmount: s.cost,
            paymentStatus: "Не оплачен",
            source: "task",
          })),
        });
      }
    }
  }
}
