"use client";

import { useMemo, useState } from "react";
import { computeRecordSlices, formatMoney, type CostRecordItem } from "@/lib/finance";
import { cn } from "@/lib/utils";

type Period = "day" | "month" | "year";

const PERIOD_LABELS: Record<Period, string> = { day: "Дни", month: "Месяцы", year: "Годы" };

function releaseDateOf(rec: CostRecordItem): string | null {
  const mid = rec.dtNumber.split("/")[1] ?? "";
  if (!/^\d{6}$/.test(mid)) return null;
  return `20${mid.slice(4, 6)}-${mid.slice(2, 4)}-${mid.slice(0, 2)}`;
}

function dateKeyOf(rec: CostRecordItem): string {
  return releaseDateOf(rec) ?? (rec.createdAt ? rec.createdAt.slice(0, 10) : "");
}

function bucketOf(iso: string, period: Period): string {
  if (!iso) return "Без даты";
  const [y, m, d] = iso.split("-");
  if (period === "day") return `${d}.${m}.${y.slice(2)}`;
  if (period === "month") return `${m}.${y}`;
  return y;
}

function sortKeyOf(iso: string, period: Period): string {
  if (!iso) return "9999";
  if (period === "day") return iso;
  if (period === "month") return iso.slice(0, 7);
  return iso.slice(0, 4);
}

export function FinanceCharts({ records }: { records: CostRecordItem[] }) {
  const [period, setPeriod] = useState<Period>("month");
  const [rangeFrom, setRangeFrom] = useState("");
  const [rangeTo, setRangeTo] = useState("");

  const series = useMemo(() => {
    const buckets = new Map<string, { sortKey: string; income: number; expense: number; profit: number }>();
    for (const rec of records) {
      const iso = dateKeyOf(rec);
      const key = bucketOf(iso, period);
      const slices = computeRecordSlices(rec);
      let servicesOut = 0;
      let servicesIn = 0;
      let taxServices = 0;
      for (const line of rec.rebillLines ?? []) {
        servicesOut += Number(line.outgoingAmount || 0);
        servicesIn += Number(line.incomingAmount || 0);
        taxServices += Number(line.taxService || 0);
      }
      const income = Number(rec.totalRub || 0) + servicesOut;
      const expense = servicesIn + Number(rec.taxDt || 0) + taxServices + slices.totalBkt;
      const bucket = buckets.get(key) ?? { sortKey: sortKeyOf(iso, period), income: 0, expense: 0, profit: 0 };
      bucket.income += income;
      bucket.expense += expense;
      bucket.profit += slices.totalProfit;
      buckets.set(key, bucket);
    }
    return [...buckets.entries()]
      .map(([key, v]) => ({ key, ...v }))
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  }, [records, period]);

  const maxValue = useMemo(() => Math.max(1, ...series.flatMap((b) => [b.income, b.expense, Math.abs(b.profit)])), [series]);

  const customerProfitability = useMemo(() => {
    const from = rangeFrom ? new Date(rangeFrom + "T00:00:00") : null;
    const to = rangeTo ? new Date(rangeTo + "T23:59:59") : null;
    const byCustomer = new Map<string, { profit: number; days: number; count: number }>();
    for (const rec of records) {
      if (rec.paymentStatus !== "Оплачен") continue;
      const paidAt = new Date(rec.updatedAt);
      if (from && paidAt < from) continue;
      if (to && paidAt > to) continue;
      const customer = rec.customer || "Без заказчика";
      const slices = computeRecordSlices(rec);
      const created = rec.taskCreatedAt ? new Date(rec.taskCreatedAt) : null;
      const days = created ? Math.max(1, Math.round((paidAt.getTime() - created.getTime()) / 86_400_000)) : 30;
      const entry = byCustomer.get(customer) ?? { profit: 0, days: 0, count: 0 };
      entry.profit += slices.totalProfit;
      entry.days += days;
      entry.count += 1;
      byCustomer.set(customer, entry);
    }
    return [...byCustomer.entries()]
      .map(([customer, v]) => ({ customer, rate: v.profit / Math.max(1, v.days), profit: v.profit, days: v.days, count: v.count }))
      .sort((a, b) => b.rate - a.rate);
  }, [records, rangeFrom, rangeTo]);

  const maxRate = Math.max(1, ...customerProfitability.map((c) => Math.abs(c.rate)));

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-800">Доходы, расходы и прибыль</h3>
          <div className="flex gap-1">
            {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={cn("cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition", period === p ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}
              >
                {PERIOD_LABELS[p]}
              </button>
            ))}
          </div>
        </div>
        <div className="mb-3 flex flex-wrap gap-4 text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-blue-500" /> Доходы</span>
          <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-rose-400" /> Расходы</span>
          <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Прибыль</span>
        </div>
        {series.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">Нет данных для диаграммы</p>
        ) : (
          <div className="flex items-end gap-3 overflow-x-auto pb-2" style={{ minHeight: 220 }}>
            {series.map((bucket) => {
              const scale = (v: number) => Math.max(2, Math.round((Math.abs(v) / maxValue) * 160));
              return (
                <div key={bucket.key} className="flex min-w-[64px] flex-1 flex-col items-center gap-1">
                  <div className="flex h-[170px] items-end gap-1">
                    <div className="w-4 rounded-t bg-blue-500" style={{ height: scale(bucket.income) }} title={`Доходы: ${formatMoney(bucket.income)} ₽`} />
                    <div className="w-4 rounded-t bg-rose-400" style={{ height: scale(bucket.expense) }} title={`Расходы: ${formatMoney(bucket.expense)} ₽`} />
                    <div className={cn("w-4 rounded-t", bucket.profit >= 0 ? "bg-emerald-500" : "bg-rose-600")} style={{ height: scale(bucket.profit) }} title={`Прибыль: ${formatMoney(bucket.profit)} ₽`} />
                  </div>
                  <span className="text-[10px] font-medium text-slate-500">{bucket.key}</span>
                  <span className={cn("text-[10px] font-semibold", bucket.profit >= 0 ? "text-emerald-700" : "text-rose-700")}>{formatMoney(bucket.profit)} ₽</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-800">Прибыльность заказчиков (прибыль в день по оплаченным)</h3>
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span>за период</span>
            <input type="date" value={rangeFrom} onChange={(e) => setRangeFrom(e.target.value)} className="h-8 w-[9.6rem] rounded-md border border-slate-200 px-1.5 text-xs" aria-label="Период с" />
            <span>—</span>
            <input type="date" value={rangeTo} onChange={(e) => setRangeTo(e.target.value)} className="h-8 w-[9.6rem] rounded-md border border-slate-200 px-1.5 text-xs" aria-label="Период по" />
          </div>
        </div>
        {customerProfitability.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">Нет оплаченных записей за выбранный период</p>
        ) : (
          <div className="space-y-2">
            {customerProfitability.map((row) => (
              <div key={row.customer} className="flex items-center gap-3">
                <span className="w-44 shrink-0 truncate text-xs font-medium text-slate-700" title={row.customer}>{row.customer}</span>
                <div className="h-5 flex-1 overflow-hidden rounded bg-slate-100">
                  <div
                    className={cn("h-full rounded", row.rate >= 0 ? "bg-emerald-500" : "bg-rose-500")}
                    style={{ width: `${Math.max(2, (Math.abs(row.rate) / maxRate) * 100)}%` }}
                    title={`${formatMoney(row.rate)} ₽/день · всего ${formatMoney(row.profit)} ₽ за ${row.days} дн. · ${row.count} ДТ`}
                  />
                </div>
                <span className={cn("w-28 shrink-0 text-right text-xs font-semibold", row.rate >= 0 ? "text-emerald-700" : "text-rose-700")}>
                  {formatMoney(Math.round(row.rate))} ₽/день
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-[10px] text-slate-400">Время обработки — от создания карточки задачи до оплаты записи. Чем больше прибыль за меньшее время, тем выше полоса.</p>
      </div>
    </div>
  );
}
