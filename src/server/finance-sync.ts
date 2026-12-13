import { normalizeCustomsDeclarations } from "@/lib/types";
import { prisma } from "@/server/prisma";

function formatDtNumber(item: { officeCode: string; date: string; number: string }): string {
  return `${item.officeCode}/${item.date}/${item.number}`;
}

/**
 * Propagates a task's customer and per-DT services into its linked finance cost records.
 * Adds missing rebill lines (service cost as вх. сумма) and fills an empty «Заказчик».
 * Corrects or removes only pristine auto-generated lines (no invoices, no outgoing amount,
 * no tax) — anything the accountant touched is left alone. Paid records are skipped entirely.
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

  // auto-register new service names in the directory
  const names = [...new Set(declarations.flatMap((d) => (d.services ?? []).map((sv) => sv.name.trim())).filter(Boolean))];
  if (names.length) {
    const known = new Set((await prisma.financeService.findMany({ where: { name: { in: names } }, select: { name: true } })).map((e) => e.name));
    const missing = names.filter((n) => !known.has(n));
    if (missing.length) await prisma.financeService.createMany({ data: missing.map((name) => ({ name })) });
  }

  const records = await prisma.financeCostRecord.findMany({
    where: { taskId, stage: { not: "paid" } },
    include: { rebillLines: true },
  });
  if (!records.length) return;

  for (const decl of declarations) {
    const services = (decl.services ?? []).filter((s) => s.name.trim());
    const dtNumber = formatDtNumber(decl);
    for (const record of records.filter((r) => r.dtNumber.trim() === dtNumber)) {
      const wanted = new Set(services.map((s) => `${s.name}::${s.cost}`));
      const pristine = (line: { incomingInvoice: string; outgoingInvoice: string; outgoingAmount: number; taxService: number }) =>
        !line.incomingInvoice && !line.outgoingInvoice && line.outgoingAmount === 0 && line.taxService === 0;

      // remove pristine lines that no longer match any declaration service exactly
      // (covers corrected costs and removed services); pristine = never touched by accountant
      const stale = record.rebillLines.filter((line) =>
        pristine(line) &&
        line.incomingAmount > 0 &&
        !wanted.has(`${line.serviceName}::${line.incomingAmount}`) &&
        // only when the same service name is (or was) task-derived: name present on the DT
        // with a different cost, or the record has other exact-matching lines proving sync origin
        (services.some((s) => s.name === line.serviceName) ||
          record.rebillLines.some((other) => other.id !== line.id && wanted.has(`${other.serviceName}::${other.incomingAmount}`)))
      );
      if (stale.length) {
        await prisma.financeRebillLine.deleteMany({ where: { id: { in: stale.map((l) => l.id) } } });
      }

      const existing = new Set(
        record.rebillLines.filter((l) => !stale.some((st) => st.id === l.id)).map((l) => `${l.serviceName}::${l.incomingAmount}`)
      );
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
