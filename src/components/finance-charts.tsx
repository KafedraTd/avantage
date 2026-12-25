"use client";

import { useMemo, useState } from "react";
import { computeRecordSlices, formatMoney, type CostRecordItem } from "@/lib/finance";
import { cn } from "@/lib/utils";

type Period = "day" | "month" | "year";
type StatusFilter = "all" | "paid" | "unpaid";
type Metric = "income" | "expense" | "profit";
type ChartKind = "bar" | "line";

const PERIOD_LABELS: Record<Period, string> = { day: "Дни", month: "Месяцы", year: "Годы" };
const STATUS_LABELS: Record<StatusFilter, string> = { all: "Все", paid: "Оплачено", unpaid: "Не оплачено" };
const METRIC_LABELS: Record<Metric, string> = { income: "Доходы", expense: "Расходы", profit: "Прибыль" };
const METRIC_COLORS: Record<Metric, string> = { income: "#3b82f6", expense: "#fb7185", profit: "#10b981" };

function Segmented<T extends string>({ options, value, onChange, ariaLabel }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; ariaLabel: string }) {
  return (
    <div className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-white" role="group" aria-label={ariaLabel}>
      {options.map((opt, index) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={cn(
            "cursor-pointer px-3 py-1 text-xs font-medium transition",
            index > 0 && "border-l border-slate-200",
            value === opt.id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100",
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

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
  const [status, setStatus] = useState<StatusFilter>("all");
  const [metric, setMetric] = useState<Metric | "all">("all");
  const [chartKind, setChartKind] = useState<ChartKind>("bar");
  const [rangeFrom, setRangeFrom] = useState("");
  const [rangeTo, setRangeTo] = useState("");

  const series = useMemo(() => {
    const buckets = new Map<string, { sortKey: string; income: number; expense: number; profit: number }>();
    for (const rec of records) {
      if (status === "paid" && rec.paymentStatus !== "Оплачен") continue;
      if (status === "unpaid" && rec.paymentStatus === "Оплачен") continue;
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
  }, [records, period, status]);

  const metrics: Metric[] = metric === "all" ? ["income", "expense", "profit"] : [metric];
  const maxValue = useMemo(() => Math.max(1, ...series.flatMap((b) => metrics.map((m) => Math.abs(b[m])))), [series, metric]);

  const customerProfitability = useMemo(() => {
    const from = rangeFrom ? new Date(rangeFrom + "T00:00:00") : null;
    const to = rangeTo ? new Date(rangeTo + "T23:59:59") : null;
    const byCustomer = new Map<string, { profit: number; days: number; count: number }>();
    for (const rec of records) {
      if (rec.paymentStatus !== "Оплачен") continue;
      const paidAt = new Date(rec.paidAt ?? rec.updatedAt);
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

  const CHART_H = 170;
  const SLOT = metric === "all" ? 76 : 44;

  const linePoints = useMemo(() => {
    if (chartKind !== "line" || series.length === 0) return null;
    const width = Math.max(320, series.length * SLOT);
    const stepX = series.length > 1 ? (width - 60) / (series.length - 1) : 0;
    // signed scale: losses plot below the zero line instead of mirroring as gains
    const values = series.flatMap((b) => metrics.map((m) => b[m]));
    const minV = Math.min(0, ...values);
    const topV = Math.max(1, ...values);
    const span = topV - minV || 1;
    const yOf = (v: number) => CHART_H - 6 - ((v - minV) / span) * (CHART_H - 16);
    return {
      zeroY: yOf(0),
      lines: metrics.map((m) => ({
        metric: m,
        width,
        points: series.map((b, i) => ({
          x: 30 + i * stepX,
          y: yOf(b[m]),
          value: b[m],
          key: b.key,
        })),
      })),
    };
  }, [chartKind, series, metrics]);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h3 className="mr-auto text-sm font-semibold text-slate-800">Доходы, расходы и прибыль</h3>
          <Segmented ariaLabel="Период группировки" value={period} onChange={setPeriod} options={(Object.keys(PERIOD_LABELS) as Period[]).map((p) => ({ id: p, label: PERIOD_LABELS[p] }))} />
          <Segmented ariaLabel="Статус оплаты" value={status} onChange={setStatus} options={(Object.keys(STATUS_LABELS) as StatusFilter[]).map((v) => ({ id: v, label: STATUS_LABELS[v] }))} />
          <Segmented<Metric | "all"> ariaLabel="Показатель" value={metric} onChange={setMetric} options={[{ id: "all", label: "Все" }, ...(Object.keys(METRIC_LABELS) as Metric[]).map((m) => ({ id: m, label: METRIC_LABELS[m] }))]} />
          <Segmented ariaLabel="Вид отображения" value={chartKind} onChange={setChartKind} options={[{ id: "bar", label: "Диаграмма" }, { id: "line", label: "График" }]} />
        </div>
        <div className="mb-3 flex flex-wrap gap-4 text-[11px] text-slate-500">
          {metrics.map((m) => (
            <span key={m} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: METRIC_COLORS[m] }} /> {METRIC_LABELS[m]}</span>
          ))}
        </div>
        {series.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">Нет данных для диаграммы</p>
        ) : chartKind === "bar" ? (
          <div className="overflow-x-auto pb-2">
            <div className="flex items-end justify-start gap-4" style={{ minHeight: 220 }}>
              {series.map((bucket) => {
                const scale = (v: number) => Math.max(2, Math.round((Math.abs(v) / maxValue) * 160));
                return (
                  <div key={bucket.key} className="flex w-[72px] shrink-0 flex-col items-center gap-1">
                    <div className="flex h-[170px] items-end gap-1">
                      {metrics.map((m) => (
                        <div
                          key={m}
                          className="w-4 rounded-t"
                          style={{ height: scale(bucket[m]), backgroundColor: m === "profit" && bucket.profit < 0 ? "#e11d48" : METRIC_COLORS[m] }}
                          title={`${METRIC_LABELS[m]}: ${formatMoney(bucket[m])} ₽`}
                        />
                      ))}
                    </div>
                    <span className="text-[10px] font-medium text-slate-500">{bucket.key}</span>
                    <span className={cn("text-[10px] font-semibold", bucket.profit >= 0 ? "text-emerald-700" : "text-rose-700")}>{formatMoney(bucket.profit)} ₽</span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto pb-2">
            <svg width={linePoints?.lines[0]?.width ?? 320} height={CHART_H + 42} className="block">
              <line x1="20" y1={linePoints?.zeroY ?? CHART_H} x2={(linePoints?.lines[0]?.width ?? 320) - 10} y2={linePoints?.zeroY ?? CHART_H} stroke="#e2e8f0" strokeWidth="1" />
              {linePoints?.lines.map((seriesLine) => (
                <g key={seriesLine.metric}>
                  <polyline
                    fill="none"
                    stroke={METRIC_COLORS[seriesLine.metric]}
                    strokeWidth="2"
                    points={seriesLine.points.map((pt) => `${pt.x},${pt.y}`).join(" ")}
                  />
                  {seriesLine.points.map((pt) => (
                    <circle key={`${seriesLine.metric}-${pt.key}`} cx={pt.x} cy={pt.y} r="3" fill={METRIC_COLORS[seriesLine.metric]}>
                      <title>{`${pt.key} · ${METRIC_LABELS[seriesLine.metric]}: ${formatMoney(pt.value)} ₽`}</title>
                    </circle>
                  ))}
                </g>
              ))}
              {series.map((b, i) => {
                const pts = linePoints?.lines[0]?.points ?? [];
                const x = pts[i]?.x ?? 0;
                return (
                  <text key={`lbl-${b.key}`} x={x} y={CHART_H + 16} textAnchor="middle" fontSize="10" fill="#64748b">{b.key}</text>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-800">Прибыльность заказчиков (прибыль в день по оплаченным)</h3>
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span>за период</span>
            <input type="date" value={rangeFrom} onChange={(e) => setRangeFrom(e.target.value)} className="date-compact h-8 w-[7.6rem] rounded-md border border-slate-200 px-1.5 text-xs" aria-label="Период с" />
            <span>—</span>
            <input type="date" value={rangeTo} onChange={(e) => setRangeTo(e.target.value)} className="date-compact h-8 w-[7.6rem] rounded-md border border-slate-200 px-1.5 text-xs" aria-label="Период по" />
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
