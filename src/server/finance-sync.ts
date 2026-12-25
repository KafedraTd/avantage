import { normalizeCustomsDeclarations } from "@/lib/types";
import { prisma } from "@/server/prisma";

/**
 * Propagates a task's customer into its linked finance cost records and keeps
 * declaration services, milestone marks and rebill lines mutually consistent.
 */
export async function syncTaskToFinance(taskId: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { customsDeclaration: true, customerName: true },
  });
  if (!task) return;
  const declarations = normalizeCustomsDeclarations(task.customsDeclaration as never);

  if (task.customerName) {
    const counterparty = await prisma.financeCounterparty.findFirst({
      where: { name: { equals: task.customerName, mode: "insensitive" } },
      select: { id: true, name: true, persons: true },
    });
    const firstPerson = counterparty && Array.isArray(counterparty.persons) && counterparty.persons.length
      ? (counterparty.persons[0] as { fullName?: string })?.fullName ?? ""
      : "";
    await prisma.financeCostRecord.updateMany({
      where: { taskId, customer: "", stage: { not: "paid" } },
      data: {
        customer: counterparty?.name ?? task.customerName,
        ...(counterparty ? { customerId: counterparty.id } : {}),
      },
    });
    if (counterparty) {
      // backfill the counterparty link on records that already carry the customer name
      await prisma.financeCostRecord.updateMany({
        where: { taskId, customerId: null, customer: counterparty.name, stage: { not: "paid" } },
        data: { customerId: counterparty.id },
      });
    }
    if (firstPerson) {
      await prisma.financeCostRecord.updateMany({
        where: { taskId, clientManager: "", stage: { not: "paid" } },
        data: { clientManager: firstPerson },
      });
    }
  }

  if (declarations.length) {
    const names = [...new Set(declarations.flatMap((d) => (d.services ?? []).map((sv) => sv.name.trim())).filter(Boolean))];
    if (names.length) {
      const known = new Set((await prisma.financeService.findMany({ where: { name: { in: names } }, select: { name: true } })).map((e) => e.name));
      const missing = names.filter((n) => !known.has(n));
      if (missing.length) await prisma.financeService.createMany({ data: missing.map((name) => ({ name })) });
    }
  }

  // declaration services ⟷ milestone marks are one dataset; marks project into rebill lines
  const { projectDeclarationServicesToMarks, syncMarksToFinance } = await import("@/server/mark-sync");
  await projectDeclarationServicesToMarks(taskId).catch(() => null);
  await syncMarksToFinance(taskId).catch(() => null);
}
