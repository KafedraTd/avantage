import { normalizeCustomsDeclarations } from "@/lib/types";
import { prisma } from "@/server/prisma";

function formatDtNumber(item: { officeCode: string; date: string; number: string }): string {
  return `${item.officeCode}/${item.date}/${item.number}`;
}

function key(name: string, cost: number): string {
  return JSON.stringify([name, cost]);
}

/**
 * Propagates a task's customer and per-DT services into its linked finance cost records.
 * Task-derived lines carry source="task": exact multiset matches are kept, missing ones added,
 * stale ones deleted. Legacy pristine lines (pre-migration, source="") that exactly match a
 * declaration service are adopted as task-derived. Manual lines are never deleted.
 * Paid records are skipped entirely.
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

  // multiset of wanted services per DT (duplicates of name+cost count individually)
  const servicesByDt = new Map<string, { name: string; cost: number }[]>();
  for (const decl of declarations) {
    const dtNumber = formatDtNumber(decl);
    const list = servicesByDt.get(dtNumber) ?? [];
    for (const svc of decl.services ?? []) {
      if (svc.name.trim()) list.push({ name: svc.name.trim(), cost: svc.cost });
    }
    servicesByDt.set(dtNumber, list);
  }

  const records = await prisma.financeCostRecord.findMany({
    where: { taskId, stage: { not: "paid" } },
    include: { rebillLines: true },
  });
  if (!records.length) return;

  for (const [dtNumber, wantedList] of servicesByDt) {
    for (const record of records.filter((r) => r.dtNumber.trim() === dtNumber)) {
      // adopt pristine legacy lines exactly matching a declaration service (pre-migration rows)
      const legacyAdopted = record.rebillLines.filter((l) =>
        l.source === "" && l.paymentStatus === "Не оплачен" && !l.incomingInvoice && !l.outgoingInvoice && l.outgoingAmount === 0 && l.taxService === 0 &&
        wantedList.some((s) => s.name === l.serviceName && s.cost === l.incomingAmount)
      );
      if (legacyAdopted.length) {
        await prisma.financeRebillLine.updateMany({ where: { id: { in: legacyAdopted.map((l) => l.id) } }, data: { source: "task" } });
        for (const l of legacyAdopted) l.source = "task";
      }

      // consume wanted entries against existing lines (task + manual), tracking multiplicity
      const remaining = new Map<string, number>();
      for (const svc of wantedList) remaining.set(key(svc.name, svc.cost), (remaining.get(key(svc.name, svc.cost)) ?? 0) + 1);

      const matchedLineIds = new Set<string>();
      for (const line of record.rebillLines) {
        const k = key(line.serviceName, line.incomingAmount);
        const left = remaining.get(k) ?? 0;
        if (left > 0) {
          remaining.set(k, left - 1);
          matchedLineIds.add(line.id);
        }
      }

      // stale = task-sourced lines not matched by any wanted service
      const stale = record.rebillLines.filter((l) => l.source === "task" && !matchedLineIds.has(l.id));
      if (stale.length) {
        await prisma.financeRebillLine.deleteMany({ where: { id: { in: stale.map((l) => l.id) } } });
      }

      // add whatever is still wanted
      const toAdd: { name: string; cost: number }[] = [];
      for (const [k, count] of remaining) {
        const [name, costRaw] = JSON.parse(k) as [string, number];
        for (let i = 0; i < count; i++) toAdd.push({ name, cost: costRaw });
      }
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
