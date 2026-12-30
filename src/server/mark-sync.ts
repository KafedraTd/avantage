import { normalizeCustomsDeclarations } from "@/lib/types";
import { prisma } from "@/server/prisma";

function formatDtNumber(item: { officeCode: string; date: string; number: string }): string {
  return `${item.officeCode}/${item.date}/${item.number}`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Declaration services (sticker «Номер ДТ») and service-kind milestone marks bound to a DT
 * are two views of the same data. This projects declaration services into marks:
 * missing ones are created on the task's latest move, stale ones removed.
 */
export async function projectDeclarationServicesToMarks(taskId: string) {
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { customsDeclaration: true } });
  if (!task) return;
  const declarations = normalizeCustomsDeclarations(task.customsDeclaration as never);

  // wanted service entries per DT (multiset: name+cost pairs)
  const wanted = new Map<string, { name: string; cost: number; date?: string | null }[]>();
  for (const decl of declarations) {
    const dt = formatDtNumber(decl);
    const list = wanted.get(dt) ?? [];
    for (const svc of decl.services ?? []) {
      if (svc.name.trim() && svc.cost > 0) list.push({ name: svc.name.trim(), cost: svc.cost, date: (svc as { date?: string | null }).date ?? null });
    }
    wanted.set(dt, list);
  }
  const validDts = new Set(wanted.keys());

  const existing = await prisma.taskMilestoneMark.findMany({
    where: { taskId, listKind: "services", dtNumber: { not: "" } },
    orderBy: { createdAt: "asc" },
  });

  // consume existing marks against wanted entries (match by dt+title+cost)
  const remaining = new Map<string, number>();
  for (const [dt, list] of wanted) {
    for (const svc of list) {
      const k = `${dt}|${JSON.stringify([svc.name, svc.cost])}`;
      remaining.set(k, (remaining.get(k) ?? 0) + 1);
    }
  }
  const staleIds: string[] = [];
  for (const mark of existing) {
    if (!validDts.has(mark.dtNumber)) {
      staleIds.push(mark.id);
      continue;
    }
    const k = `${mark.dtNumber}|${JSON.stringify([mark.title, Number(mark.cost) / 100])}`;
    const left = remaining.get(k) ?? 0;
    if (left > 0) remaining.set(k, left - 1);
    else staleIds.push(mark.id);
  }
  // a stale mark whose dt+title still exists at a different cost is a price edit:
  // update it in place so its identity (and the linked rebill line) survives
  const staleMarks = existing.filter((m) => staleIds.includes(m.id));
  const trulyStale: string[] = [];
  for (const mark of staleMarks) {
    if (!validDts.has(mark.dtNumber)) {
      trulyStale.push(mark.id);
      continue;
    }
    let reused = false;
    // collect unmatched wanted entries of the same DT that share the title (price edit)
    // or the cost (rename) — a unique candidate means the service was edited, not replaced
    const nameMatches: string[] = [];
    const costMatches: string[] = [];
    for (const [k, count] of remaining) {
      if (count <= 0) continue;
      const sep = k.indexOf("|");
      if (k.slice(0, sep) !== mark.dtNumber) continue;
      const [name, cost] = JSON.parse(k.slice(sep + 1)) as [string, number];
      if (name === mark.title) nameMatches.push(k);
      else if (Math.round(cost * 100) === Number(mark.cost)) costMatches.push(k);
    }
    const chosen = nameMatches[0] ?? (costMatches.length === 1 ? costMatches[0] : undefined);
    if (chosen) {
      const sep = chosen.indexOf("|");
      const [newName, newCost] = JSON.parse(chosen.slice(sep + 1)) as [string, number];
      await prisma.taskMilestoneMark.update({
        where: { id: mark.id },
        data: { title: newName, cost: BigInt(Math.round(newCost * 100)) },
      });
      remaining.set(chosen, (remaining.get(chosen) ?? 1) - 1);
      reused = true;
    }
    if (!reused) trulyStale.push(mark.id);
  }
  if (trulyStale.length) await prisma.taskMilestoneMark.deleteMany({ where: { id: { in: trulyStale } } });

  // create missing marks on the latest move
  const toCreate: { dt: string; name: string; cost: number; date?: string | null }[] = [];
  for (const [k, count] of remaining) {
    if (count <= 0) continue;
    const sep = k.indexOf("|");
    const dt = k.slice(0, sep);
    const [name, cost] = JSON.parse(k.slice(sep + 1)) as [string, number];
    // duplicates of the same service at the same price pair per occurrence:
    // the i-th new mark takes the i-th matching entry's date, not always the first one's
    const matches = (wanted.get(dt) ?? []).filter((entry) => entry.name === name && entry.cost === cost);
    for (let i = 0; i < count; i++) toCreate.push({ dt, name, cost, date: matches[i]?.date ?? matches[0]?.date ?? null });
  }
  if (toCreate.length) {
    const lastMove = await prisma.taskColumnMove.findFirst({ where: { taskId }, orderBy: { enteredAt: "desc" }, select: { id: true } });
    if (lastMove) {
      await prisma.taskMilestoneMark.createMany({
        data: toCreate.map((entry) => ({
          moveId: lastMove.id,
          taskId,
          listKind: "services",
          listName: "Услуги",
          dtNumber: entry.dt,
          title: entry.name,
          cost: BigInt(Math.round(entry.cost * 100)),
          markDate: entry.date ? new Date(`${entry.date}T00:00:00Z`) : null,
          createdBy: "Синхронизация ДТ",
        })),
      });
    }
  }
}

/**
 * Writes declaration-service changes made through the timeline marks UI back into the
 * task's customs declarations. `op` describes the user intent; declarations are the
 * source of truth for service-kind DT-bound marks, so the projection is rerun after.
 */
export async function mutateDeclarationService(taskId: string, op:
  | { type: "add"; dtNumber: string; name: string; cost: number; date?: string | null }
  | { type: "remove"; dtNumber: string; title: string; cost: number }
  | { type: "update"; dtNumber: string; oldTitle: string; oldCost: number; newTitle: string; newCost: number; date?: string | null }
) {
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { customsDeclaration: true } });
  if (!task) return false;
  const declarations = normalizeCustomsDeclarations(task.customsDeclaration as never);
  const index = declarations.findIndex((decl) => formatDtNumber(decl) === op.dtNumber);
  if (index < 0) return false;
  const decl = declarations[index];
  const services = [...(decl.services ?? [])];
  if (op.type === "add") {
    services.push({ name: op.name, cost: op.cost, ...(op.date ? { date: op.date } : {}) });
  } else {
    const matchCost = op.type === "remove" ? op.cost : op.oldCost;
    const matchTitle = op.type === "remove" ? op.title : op.oldTitle;
    const at = services.findIndex((svc) => svc.name === matchTitle && svc.cost === matchCost);
    const fallback = at < 0 ? services.findIndex((svc) => svc.name === matchTitle) : at;
    if (fallback < 0) return false;
    if (op.type === "remove") services.splice(fallback, 1);
    else services[fallback] = { ...services[fallback], name: op.newTitle, cost: op.newCost, ...(op.date !== undefined ? { date: op.date } : {}) };
  }
  declarations[index] = { ...decl, services };
  await prisma.task.update({ where: { id: taskId }, data: { customsDeclaration: declarations.length ? (declarations as never) : (null as never) } });
  return true;
}

/**
 * Projects a task's milestone marks into finance rebill lines:
 * DT-bound marks go to their declaration's record in full, task-level marks split evenly.
 * Lines carry markId for identity; legacy task/manual lines exactly matching a mark are adopted.
 * Manual edits of the outgoing amount (margin) are preserved on re-sync.
 */
export async function syncMarksToFinance(taskId: string) {
  const records = await prisma.financeCostRecord.findMany({
    where: { taskId, stage: { not: "paid" } },
    include: { rebillLines: true },
  });
  if (!records.length) return;
  const marks = await prisma.taskMilestoneMark.findMany({
    where: { taskId, cost: { gt: 0 } },
    orderBy: { createdAt: "asc" },
  });

  // knownDts covers every record of the task (paid ones too): a DT-bound mark whose own
  // record is paid is allocated nowhere rather than being split across other declarations
  const allRecords = await prisma.financeCostRecord.findMany({ where: { taskId }, select: { dtNumber: true } });
  const knownDts = new Set(allRecords.map((r) => r.dtNumber.trim()).filter(Boolean));
  // internal (pre-registration) DT numbers stay out of the finance contour entirely
  const internalDts = new Set<string>();
  {
    const taskRow = await prisma.task.findUnique({ where: { id: taskId }, select: { customsDeclaration: true } });
    for (const decl of normalizeCustomsDeclarations(taskRow?.customsDeclaration as never)) {
      if ((decl as { internal?: boolean }).internal) internalDts.add(formatDtNumber(decl));
    }
  }
  const shareCount = records.length;

  // per-record wanted lines: markId -> {title, kopecksShare, kind}
  const wantedByRecord = new Map<string, Map<string, { title: string; kopecks: number; kind: string }>>();
  for (const record of records) wantedByRecord.set(record.id, new Map());

  const taskLevel: typeof marks = [];
  for (const mark of marks) {
    const dt = mark.dtNumber.trim();
    if (dt && internalDts.has(dt)) continue;
    if (dt && knownDts.has(dt)) {
      for (const record of records.filter((r) => r.dtNumber.trim() === dt)) {
        wantedByRecord.get(record.id)!.set(mark.id, { title: mark.title, kopecks: Number(mark.cost), kind: mark.listKind });
      }
    } else {
      taskLevel.push(mark);
    }
  }
  for (const mark of taskLevel) {
    // split evenly in kopecks; remainder goes to the first records
    const total = Number(mark.cost);
    const base = Math.floor(total / shareCount);
    let remainder = total - base * shareCount;
    for (const record of records) {
      const extra = remainder > 0 ? 1 : 0;
      remainder -= extra;
      const key = mark.id;
      const existing = wantedByRecord.get(record.id)!.get(key);
      const kopecks = base + extra + (existing?.kopecks ?? 0);
      wantedByRecord.get(record.id)!.set(key, { title: mark.title, kopecks, kind: mark.listKind });
    }
  }

  for (const record of records) {
    const wanted = wantedByRecord.get(record.id)!;
    const lines = record.rebillLines;
    const linesByMark = new Map(lines.filter((l) => l.markId).map((l) => [l.markId as string, l]));

    // adopt unlinked lines that exactly match a wanted mark (name + incoming amount)
    for (const [markId, want] of wanted) {
      if (linesByMark.has(markId)) continue;
      const candidate = lines.find((l) =>
        !l.markId && l.source !== "manual" && l.serviceName === want.title && round2(l.incomingAmount) === round2(want.kopecks / 100)
      );
      if (candidate) {
        await prisma.financeRebillLine.update({ where: { id: candidate.id }, data: { markId, source: "mark", kind: want.kind } });
        candidate.markId = markId;
        linesByMark.set(markId, candidate);
      }
    }

    // delete lines whose mark no longer applies
    const obsolete = lines.filter((l) => l.markId && !wanted.has(l.markId));
    if (obsolete.length) await prisma.financeRebillLine.deleteMany({ where: { id: { in: obsolete.map((l) => l.id) } } });

    // upsert wanted lines
    for (const [markId, want] of wanted) {
      const incoming = round2(want.kopecks / 100);
      const existing = linesByMark.get(markId);
      if (existing) {
        // preserve a manually margined outgoing amount; a zero outgoing is an unset legacy field, not a margin
        const hasMargin = existing.outgoingAmount > 0 && round2(existing.outgoingAmount) !== round2(existing.incomingAmount);
        const outgoing = hasMargin ? existing.outgoingAmount : incoming;
        const tax = round2(outgoing * 0.08);
        if (
          existing.serviceName !== want.title || round2(existing.incomingAmount) !== incoming ||
          (!hasMargin && round2(existing.outgoingAmount) !== outgoing) || round2(existing.taxService) !== tax || existing.kind !== want.kind
        ) {
          await prisma.financeRebillLine.update({
            where: { id: existing.id },
            data: { serviceName: want.title, incomingAmount: incoming, outgoingAmount: outgoing, taxService: tax, source: "mark", kind: want.kind },
          });
        }
      } else {
        await prisma.financeRebillLine.create({
          data: {
            costRecordId: record.id,
            serviceName: want.title,
            incomingAmount: incoming,
            outgoingAmount: incoming,
            paymentStatus: "Не оплачен",
            source: "mark",
            kind: want.kind,
            markId,
            taxService: round2(incoming * 0.08),
          },
        });
      }
    }
  }
}

/**
 * Reverse direction of prompt-32: manual rebill lines added in the record editor
 * become milestone marks on the task's current column. DT-bound where the record's
 * DT matches a declaration (also written into that declaration, keeping one dataset),
 * task-level otherwise. The originating line is linked to the created mark.
 */
export async function backfillManualLinesToMarks(recordId: string) {
  const record = await prisma.financeCostRecord.findUnique({
    where: { id: recordId },
    include: { rebillLines: true },
  });
  if (!record?.taskId) return;
  const taskId = record.taskId;
  const candidates = record.rebillLines.filter((l) => !l.markId && l.serviceName.trim() && l.incomingAmount > 0);
  if (!candidates.length) return;

  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { customsDeclaration: true } });
  if (!task) return;
  const declarations = normalizeCustomsDeclarations(task.customsDeclaration as never);
  const recordDt = record.dtNumber.trim();
  const declIndex = declarations.findIndex((decl) => formatDtNumber(decl) === recordDt);
  let declarationsChanged = false;

  for (const line of candidates) {
    if (declIndex >= 0) {
      const decl = declarations[declIndex];
      const services = [...(decl.services ?? [])];
      const already = services.some((svc) => svc.name === line.serviceName.trim() && svc.cost === line.incomingAmount);
      if (!already) {
        services.push({ name: line.serviceName.trim(), cost: line.incomingAmount });
        declarations[declIndex] = { ...decl, services };
        declarationsChanged = true;
      }
    }
  }
  if (declarationsChanged) {
    await prisma.task.update({ where: { id: taskId }, data: { customsDeclaration: declarations as never } });
    await projectDeclarationServicesToMarks(taskId).catch(() => null);
  }

  // link each manual line to its mark: existing after projection or newly created here
  const lastMove = await prisma.taskColumnMove.findFirst({ where: { taskId }, orderBy: { enteredAt: "desc" }, select: { id: true } });
  if (!lastMove) return;
  for (const line of candidates) {
    const dtBound = declIndex >= 0 ? recordDt : "";
    const costKopecks = BigInt(Math.round(line.incomingAmount * 100));
    let mark = await prisma.taskMilestoneMark.findFirst({
      where: { taskId, listKind: "services", title: line.serviceName.trim(), cost: costKopecks, dtNumber: dtBound },
    });
    if (!mark && !dtBound) {
      mark = await prisma.taskMilestoneMark.findFirst({
        where: { taskId, listKind: "services", title: line.serviceName.trim(), cost: costKopecks, dtNumber: "" },
      });
    }
    if (!mark) {
      mark = await prisma.taskMilestoneMark.create({
        data: {
          moveId: lastMove.id,
          taskId,
          listKind: "services",
          listName: "Услуги",
          dtNumber: dtBound,
          title: line.serviceName.trim(),
          cost: costKopecks,
          createdBy: "Перевыставление услуг",
        },
      });
    }
    await prisma.financeRebillLine.update({
      where: { id: line.id },
      data: { markId: mark.id, source: "mark", kind: "services" },
    });
  }
  await syncMarksToFinance(taskId).catch(() => null);
}

/** Convenience: run all finance-facing mark synchronization for a task. */
/**
 * Reverse direction of the rebill sync: manual edits of a mark-linked line's service name
 * or incoming amount in the finance editor are written back into the task mark (and the
 * backing declaration service when applicable), so the next projection does not revert them.
 */
export async function writeBackLineEdits(recordId: string) {
  const record = await prisma.financeCostRecord.findUnique({ where: { id: recordId }, include: { rebillLines: true } });
  if (!record?.taskId) return;
  // paid calculations are frozen: the finance sync no longer mirrors mark costs into them,
  // so their lines may legitimately diverge — writing those stale values back would revert corrections
  if (record.stage === "paid") return;
  const taskId = record.taskId;
  let mutatedDeclaration = false;
  for (const line of record.rebillLines) {
    if (!line.markId) continue;
    const mark = await prisma.taskMilestoneMark.findUnique({ where: { id: line.markId } });
    if (!mark) continue;
    const newCost = round2(Number(line.incomingAmount));
    const newTitle = (line.serviceName ?? "").trim() || mark.title;
    const costDiff = Math.round(newCost * 100) !== Number(mark.cost);
    const titleDiff = newTitle !== mark.title;
    if (!costDiff && !titleDiff) continue;
    if (mark.listKind === "services" && mark.dtNumber) {
      const ok = await mutateDeclarationService(taskId, {
        type: "update",
        dtNumber: mark.dtNumber,
        oldTitle: mark.title,
        oldCost: Number(mark.cost) / 100,
        newTitle,
        newCost,
      });
      if (ok) mutatedDeclaration = true;
    } else {
      await prisma.taskMilestoneMark.update({
        where: { id: mark.id },
        data: { title: newTitle, cost: BigInt(Math.round(newCost * 100)) },
      });
    }
  }
  if (mutatedDeclaration) await projectDeclarationServicesToMarks(taskId).catch(() => null);
}

export async function resyncTaskMarks(taskId: string) {
  await projectDeclarationServicesToMarks(taskId).catch(() => null);
  await syncMarksToFinance(taskId).catch(() => null);
}
