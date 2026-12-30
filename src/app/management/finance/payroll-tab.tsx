"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3, Kanban, Plus, Table2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/money-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/finance";

export type PayrollRow = {
  id: string;
  executor: string;
  employeeId: string | null;
  employeeName: string;
  month: number;
  year: number;
  advancePaid: number;
  advancePaidDate: string | null;
  advanceAccrued: number;
  advanceTax: number;
  salaryPaid: number;
  salaryPaidDate: string | null;
  salaryAccrued: number;
  salaryTax: number;
  totalPaid: number;
  note: string;
};

const MONTHS_RU = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];

type ViewMode = "kanban" | "table" | "charts";

function fmtDate(d: string | null): string {
  if (!d) return "—";
  return d.split("-").reverse().join(".");
}

function tax13(accrued: number): number {
  return Math.round(accrued * 0.13);
}

export function PayrollTab({ executors, employees }: {
  executors: { id: string; name: string }[];
  employees: { id: string; fullName: string }[];
}) {
  const [rows, setRows] = useState<PayrollRow[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [editing, setEditing] = useState<Partial<PayrollRow> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [totalMin, setTotalMin] = useState("");
  const [totalMax, setTotalMax] = useState("");
  const [groupMode, setGroupMode] = useState("none");
  const [chartGran, setChartGran] = useState<"day" | "month" | "year">("month");
  const [chartSeries, setChartSeries] = useState<"all" | "paid" | "tax">("all");
  const [chartFrom, setChartFrom] = useState("");
  const [chartTo, setChartTo] = useState("");

  async function load() {
    const response = await fetch("/api/management/finance/payroll", { cache: "no-store" }).catch(() => null);
    if (response?.ok) {
      const data = await response.json() as { rows?: PayrollRow[] };
      setRows(data.rows ?? []);
    }
  }

  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => rows.filter((r) => {
    if (employeeFilter && r.employeeName !== employeeFilter) return false;
    if (monthFilter && String(r.month) !== monthFilter) return false;
    if (yearFilter && String(r.year) !== yearFilter) return false;
    const min = totalMin ? Number(totalMin.replace(/\s/g, "").replace(",", ".")) * 100 : null;
    const max = totalMax ? Number(totalMax.replace(/\s/g, "").replace(",", ".")) * 100 : null;
    if (min !== null && r.totalPaid < min) return false;
    if (max !== null && r.totalPaid > max) return false;
    return true;
  }), [rows, employeeFilter, monthFilter, yearFilter, totalMin, totalMax]);

  const groupKey = (r: PayrollRow): string => {
    if (groupMode === "month") return `${r.year}-${String(r.month).padStart(2, "0")}`;
    if (groupMode === "year") return String(r.year);
    if (groupMode.startsWith("paydate")) {
      const d = r.advancePaidDate ?? r.salaryPaidDate;
      if (!d) return "Без даты";
      if (groupMode === "paydate-day") return d;
      if (groupMode === "paydate-month") return d.slice(0, 7);
      return d.slice(0, 4);
    }
    return "";
  };
  const groupLabel = (key: string): string => {
    if (!key) return "";
    if (key === "Без даты") return key;
    if (groupMode === "month") {
      const [y, m] = key.split("-");
      return `${MONTHS_RU[Number(m) - 1]} ${y}`;
    }
    if (groupMode === "year") return key;
    if (groupMode === "paydate-day") return fmtDate(key);
    if (groupMode === "paydate-month") {
      const [y, m] = key.split("-");
      return `${MONTHS_RU[Number(m) - 1]} ${y}`;
    }
    return key;
  };
  const grouped = useMemo(() => {
    if (groupMode === "none") return null;
    const map = new Map<string, PayrollRow[]>();
    for (const r of filtered) {
      const key = groupKey(r);
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered, groupMode]);

  const employeeOptions = useMemo(() => [...new Set(rows.map((r) => r.employeeName))].sort(), [rows]);
  const yearOptions = useMemo(() => [...new Set(rows.map((r) => String(r.year)))].sort().reverse(), [rows]);

  async function save() {
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      const payload = {
        executor: editing.executor ?? "",
        employeeId: editing.employeeId ?? null,
        employeeName: editing.employeeName ?? "",
        month: editing.month ?? 1,
        year: editing.year ?? new Date().getFullYear(),
        advancePaid: editing.advancePaid ?? 0,
        advancePaidDate: editing.advancePaidDate ?? null,
        advanceAccrued: editing.advanceAccrued ?? 0,
        advanceTax: editing.advanceTax ?? 0,
        salaryPaid: editing.salaryPaid ?? 0,
        salaryPaidDate: editing.salaryPaidDate ?? null,
        salaryAccrued: editing.salaryAccrued ?? 0,
        salaryTax: editing.salaryTax ?? 0,
        note: editing.note ?? "",
      };
      const response = editing.id
        ? await fetch("/api/management/finance/payroll", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editing.id, data: payload }) })
        : await fetch("/api/management/finance/payroll", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error((await response.json().catch(() => ({})))?.error ?? "Ошибка сохранения");
      setEditing(null);
      await load();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Ошибка сохранения");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Удалить запись зарплаты?")) return;
    await fetch(`/api/management/finance/payroll?id=${id}`, { method: "DELETE" }).catch(() => null);
    await load();
  }

  const openNew = () => setEditing({
    executor: executors.find((e) => e.name)?.name ?? "",
    employeeId: null,
    employeeName: "",
    month: new Date().getMonth() + 1,
    year: new Date().getFullYear(),
    advancePaid: 0, advanceAccrued: 0, advanceTax: 0,
    salaryPaid: 0, salaryAccrued: 0, salaryTax: 0,
    advancePaidDate: null, salaryPaidDate: null, note: "",
  });

  // auto tax calc helpers: when accrued changes, propose tax = 13% and paid = accrued - tax
  const applyAccrued = (field: "advance" | "salary", accrued: number) => {
    if (!editing) return;
    const tax = tax13(accrued);
    const paid = Math.max(0, accrued - tax);
    if (field === "advance") setEditing({ ...editing, advanceAccrued: accrued, advanceTax: tax, advancePaid: paid });
    else setEditing({ ...editing, salaryAccrued: accrued, salaryTax: tax, salaryPaid: paid });
  };

  const tableRow = (r: PayrollRow) => (
    <tr key={r.id} className="cursor-pointer border-t border-slate-100 align-top hover:bg-blue-50/40" onClick={() => setEditing({ ...r })}>
      <td className="max-w-[160px] px-2 py-2 font-medium text-slate-800"><span className="line-clamp-2">{r.employeeName}</span></td>
      <td className="px-2 py-2 text-slate-600">{MONTHS_RU[r.month - 1]}</td>
      <td className="px-2 py-2 text-center text-slate-600">{r.year}</td>
      <td className="px-2 py-2 text-right text-slate-600">{formatMoney(r.advanceAccrued)}</td>
      <td className="px-2 py-2 text-right text-slate-500">{formatMoney(r.advanceTax)}</td>
      <td className="px-2 py-2 text-right">{formatMoney(r.advancePaid)}</td>
      <td className="px-2 py-2 text-slate-600">{fmtDate(r.advancePaidDate)}</td>
      <td className="max-w-[180px] px-2 py-2 text-slate-600"><span className="line-clamp-2">{r.executor || "—"}</span></td>
      <td className="px-2 py-2 text-right text-slate-600">{formatMoney(r.salaryAccrued)}</td>
      <td className="px-2 py-2 text-right text-slate-500">{formatMoney(r.salaryTax)}</td>
      <td className="px-2 py-2 text-right">{formatMoney(r.salaryPaid)}</td>
      <td className="px-2 py-2 text-slate-600">{fmtDate(r.salaryPaidDate)}</td>
      <td className="px-2 py-2 text-right font-semibold text-slate-900">{formatMoney(r.totalPaid)}</td>
      <td className="max-w-[160px] px-2 py-2 text-slate-500"><span className="line-clamp-2">{r.note || ""}</span></td>
      <td className="px-2 py-2 text-right">
        <button type="button" aria-label="Удалить" onClick={(e) => { e.stopPropagation(); void remove(r.id); }} className="cursor-pointer text-slate-300 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
      </td>
    </tr>
  );

  const tableHead = (
    <tr className="text-left text-[10px] uppercase tracking-wide text-slate-400">
      <th className="px-2 py-2">Сотрудник</th>
      <th className="px-2 py-2">Месяц</th>
      <th className="px-2 py-2 text-center">Год</th>
      <th className="px-2 py-2 text-right">Аванс начисл.</th>
      <th className="px-2 py-2 text-right">НДФЛ аванс</th>
      <th className="px-2 py-2 text-right">Аванс на карту</th>
      <th className="px-2 py-2">Дата аванса</th>
      <th className="px-2 py-2">Компания</th>
      <th className="px-2 py-2 text-right">Остаток начисл.</th>
      <th className="px-2 py-2 text-right">НДФЛ остаток</th>
      <th className="px-2 py-2 text-right">Остаток на карту</th>
      <th className="px-2 py-2">Дата остатка</th>
      <th className="px-2 py-2 text-right">Итого переведено</th>
      <th className="px-2 py-2">Примечание</th>
      <th className="px-2 py-2" />
    </tr>
  );

  // charts: paid/tax totals over time with day/month/year granularity + per-employee breakdown
  const bucketOf = (d: string): string => chartGran === "day" ? d : chartGran === "month" ? d.slice(0, 7) : d.slice(0, 4);
  const bucketLabel = (key: string): string => {
    if (chartGran === "day") return fmtDate(key).slice(0, 5);
    if (chartGran === "month") return `${MONTHS_RU[Number(key.split("-")[1]) - 1].slice(0, 3)} ${key.split("-")[0].slice(2)}`;
    return key;
  };
  const chartData = useMemo(() => {
    const inRange = (d: string | null): boolean => {
      if (!d) return true;
      if (chartFrom && d < chartFrom) return false;
      if (chartTo && d > chartTo) return false;
      return true;
    };
    const map = new Map<string, { paid: number; tax: number }>();
    for (const r of filtered) {
      if (r.advancePaidDate && inRange(r.advancePaidDate)) {
        const key = bucketOf(r.advancePaidDate);
        const cur = map.get(key) ?? { paid: 0, tax: 0 };
        cur.paid += r.advancePaid; cur.tax += r.advanceTax;
        map.set(key, cur);
      }
      if (r.salaryPaidDate && inRange(r.salaryPaidDate)) {
        const key = bucketOf(r.salaryPaidDate);
        const cur = map.get(key) ?? { paid: 0, tax: 0 };
        cur.paid += r.salaryPaid; cur.tax += r.salaryTax;
        map.set(key, cur);
      }
      if (!r.advancePaidDate && !r.salaryPaidDate) {
        const key = `${r.year}-${String(r.month).padStart(2, "0")}-01`;
        const bkey = bucketOf(key);
        const cur = map.get(bkey) ?? { paid: 0, tax: 0 };
        cur.paid += r.totalPaid; cur.tax += r.advanceTax + r.salaryTax;
        map.set(bkey, cur);
      }
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered, chartGran, chartFrom, chartTo]);
  const chartMax = Math.max(1, ...chartData.map(([, v]) => chartSeries === "tax" ? v.tax : chartSeries === "paid" ? v.paid : v.paid + v.tax));
  const employeeChart = useMemo(() => {
    const map = new Map<string, { accrued: number; paid: number }>();
    for (const r of filtered) {
      const cur = map.get(r.employeeName) ?? { accrued: 0, paid: 0 };
      cur.accrued += r.advanceAccrued + r.salaryAccrued;
      cur.paid += r.totalPaid;
      map.set(r.employeeName, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].paid - a[1].paid);
  }, [filtered]);
  const empMax = Math.max(1, ...employeeChart.map(([, v]) => Math.max(v.accrued, v.paid)));

  // kanban: columns by month-year
  const kanbanColumns = useMemo(() => {
    const map = new Map<string, PayrollRow[]>();
    for (const r of filtered) {
      const key = `${r.year}-${String(r.month).padStart(2, "0")}`;
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2 pb-1">
        <select aria-label="Фильтр по сотруднику" value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)} className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs">
          <option value="">Все сотрудники</option>
          {employeeOptions.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <select aria-label="Фильтр по месяцу" value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs">
          <option value="">Все месяцы</option>
          {MONTHS_RU.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
        </select>
        <select aria-label="Фильтр по году" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs">
          <option value="">Все годы</option>
          {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <span className="flex items-center gap-1 text-xs text-slate-500">
          Итого от <Input value={totalMin} onChange={(e) => setTotalMin(e.target.value)} placeholder="0" className="h-8 w-20 text-xs" />
          до <Input value={totalMax} onChange={(e) => setTotalMax(e.target.value)} placeholder="∞" className="h-8 w-20 text-xs" />
        </span>
        <select aria-label="Группировка" value={groupMode} onChange={(e) => setGroupMode(e.target.value)} className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs">
          <option value="none">Без группировки</option>
          <option value="month">По месяцам</option>
          <option value="year">По годам</option>
          <option value="paydate-day">Дата перевода: по дням</option>
          <option value="paydate-month">Дата перевода: по месяцам</option>
          <option value="paydate-year">Дата перевода: по годам</option>
        </select>

        <div className="ml-auto flex items-center gap-2">
          <div className="flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5">
            <button type="button" onClick={() => setViewMode("kanban")} className={cn("flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium", viewMode === "kanban" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>
              <Kanban className="h-3.5 w-3.5" /> Канбан
            </button>
            <button type="button" onClick={() => setViewMode("table")} className={cn("flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium", viewMode === "table" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>
              <Table2 className="h-3.5 w-3.5" /> Таблица
            </button>
            <button type="button" onClick={() => setViewMode("charts")} className={cn("flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium", viewMode === "charts" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>
              <BarChart3 className="h-3.5 w-3.5" /> Диаграммы
            </button>
          </div>
          <Button size="sm" onClick={openNew} className="h-8 gap-1 text-xs"><Plus className="h-3.5 w-3.5" /> Запись</Button>
        </div>
      </div>

      {viewMode === "table" && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-xs">
            <thead>{tableHead}</thead>
            <tbody>
              {grouped ? grouped.map(([key, list]) => (
                <>
                  <tr key={`h-${key}`} className="border-t border-slate-200 bg-slate-50">
                    <td colSpan={15} className="px-2 py-1.5 text-[11px] font-semibold text-slate-600">{groupLabel(key)} · {list.length} · {formatMoney(list.reduce((a, r) => a + r.totalPaid, 0))} ₽</td>
                  </tr>
                  {list.map(tableRow)}
                </>
              )) : filtered.map(tableRow)}
              {!filtered.length && <tr><td colSpan={15} className="px-3 py-8 text-center text-slate-400">Нет записей — добавьте первую кнопкой «Запись»</td></tr>}
            </tbody>
            {filtered.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-semibold">
                  <td colSpan={15} className="px-2 py-2 text-slate-700">
                    Итого по выборке — Начислено: <b>{formatMoney(filtered.reduce((a, r) => a + r.advanceAccrued + r.salaryAccrued, 0))} ₽</b> · НДФЛ: <b>{formatMoney(filtered.reduce((a, r) => a + r.advanceTax + r.salaryTax, 0))} ₽</b> · Переведено: <b className="text-emerald-800">{formatMoney(filtered.reduce((a, r) => a + r.totalPaid, 0))} ₽</b>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {viewMode === "kanban" && (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {kanbanColumns.map(([key, list]) => (
            <div key={key} className="w-64 shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-2">
              <p className="mb-2 px-1 text-xs font-semibold text-slate-600">{groupLabel(key) || key} · {formatMoney(list.reduce((a, r) => a + r.totalPaid, 0))} ₽</p>
              <div className="space-y-2">
                {list.map((r) => (
                  <div key={r.id} onClick={() => setEditing({ ...r })} className="cursor-pointer rounded-lg border border-slate-200 bg-white p-2.5 shadow-xs transition hover:border-blue-300 hover:shadow-md">
                    <p className="text-xs font-semibold text-slate-900">{r.employeeName}</p>
                    <p className="text-[11px] text-slate-500">{r.executor || "—"}</p>
                    <div className="mt-1.5 flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">аванс {formatMoney(r.advancePaid)} · остаток {formatMoney(r.salaryPaid)}</span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-emerald-700">Итого: {formatMoney(r.totalPaid)} ₽</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {!kanbanColumns.length && <p className="px-3 py-8 text-sm text-slate-400">Нет записей</p>}
        </div>
      )}

      {viewMode === "charts" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
              {([["day", "Дни"], ["month", "Месяцы"], ["year", "Годы"]] as const).map(([key, label]) => (
                <button key={key} type="button" onClick={() => setChartGran(key)} className={cn("cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium", chartGran === key ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>{label}</button>
              ))}
            </div>
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
              {([["all", "Все"], ["paid", "Выплачено"], ["tax", "НДФЛ"]] as const).map(([key, label]) => (
                <button key={key} type="button" onClick={() => setChartSeries(key)} className={cn("cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium", chartSeries === key ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>{label}</button>
              ))}
            </div>
            <span className="flex items-center gap-1 text-xs text-slate-500">
              Период <Input type="date" aria-label="Период диаграммы: с" value={chartFrom} onChange={(e) => setChartFrom(e.target.value)} className="h-8 w-[9.2rem] text-xs [&::-webkit-calendar-picker-indicator]:ml-[5px]" />
              — <Input type="date" aria-label="Период диаграммы: по" value={chartTo} onChange={(e) => setChartTo(e.target.value)} className="h-8 w-[9.2rem] text-xs [&::-webkit-calendar-picker-indicator]:ml-[5px]" />
              {(chartFrom || chartTo) && <button type="button" onClick={() => { setChartFrom(""); setChartTo(""); }} className="cursor-pointer text-slate-400 hover:text-slate-700">×</button>}
            </span>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Выплаты и НДФЛ по датам перевода</p>
            <div className="flex h-48 items-end gap-2 overflow-x-auto">
              {chartData.map(([key, v]) => (
                <div key={key} className="flex w-16 shrink-0 flex-col items-center gap-1">
                  <span className="text-[10px] font-medium text-slate-600">{formatMoney(chartSeries === "tax" ? v.tax : chartSeries === "paid" ? v.paid : v.paid + v.tax)}</span>
                  <div className="flex w-10 flex-col justify-end" style={{ height: "150px" }}>
                    {(chartSeries === "all" || chartSeries === "tax") && <div className="w-10 rounded-t bg-rose-400/80" style={{ height: `${Math.max(1, (v.tax / chartMax) * 150)}px` }} title={`НДФЛ: ${formatMoney(v.tax)}`} />}
                    {(chartSeries === "all" || chartSeries === "paid") && <div className="w-10 bg-emerald-500/80" style={{ height: `${Math.max(1, (v.paid / chartMax) * 150)}px` }} title={`Выплачено: ${formatMoney(v.paid)}`} />}
                  </div>
                  <span className="text-[10px] text-slate-500">{bucketLabel(key)}</span>
                </div>
              ))}
              {!chartData.length && <p className="text-sm text-slate-400">Нет данных</p>}
            </div>
            <div className="mt-2 flex gap-4 text-[11px] text-slate-500">
              <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500/80" /> Выплачено на карту</span>
              <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-rose-400/80" /> НДФЛ</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">По сотрудникам: начислено / выплачено (за выбранный период фильтров)</p>
            <div className="space-y-1.5">
              {employeeChart.map(([name, v]) => (
                <div key={name} className="flex items-center gap-2">
                  <span className="w-40 shrink-0 truncate text-xs text-slate-700" title={name}>{name}</span>
                  <div className="flex h-4 min-w-0 flex-1 items-center gap-0.5">
                    <div className="h-4 rounded-sm bg-blue-400/70" style={{ width: `${Math.max(1, (v.accrued / empMax) * 100)}%` }} title={`Начислено: ${formatMoney(v.accrued)}`} />
                  </div>
                  <div className="flex h-4 min-w-0 flex-1 items-center gap-0.5">
                    <div className="h-4 rounded-sm bg-emerald-500/80" style={{ width: `${Math.max(1, (v.paid / empMax) * 100)}%` }} title={`Выплачено: ${formatMoney(v.paid)}`} />
                  </div>
                  <span className="w-28 shrink-0 text-right text-[10px] text-slate-500">{formatMoney(v.accrued)} / {formatMoney(v.paid)}</span>
                </div>
              ))}
              {!employeeChart.length && <p className="text-sm text-slate-400">Нет данных</p>}
            </div>
            <div className="mt-2 flex gap-4 text-[11px] text-slate-500">
              <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-blue-400/70" /> Начислено</span>
              <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500/80" /> Выплачено</span>
            </div>
          </div>
        </div>
      )}

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{editing?.id ? "Запись зарплаты" : "Новая запись зарплаты"}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-3 text-sm">
              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <Label>Компания</Label>
                  <Select value={editing.executor ?? ""} onValueChange={(v) => setEditing({ ...editing, executor: v })}>
                    <SelectTrigger aria-label="Компания" className="h-9 w-full overflow-hidden [&>span]:block [&>span]:truncate"><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent>{executors.map((e) => <SelectItem key={e.id} value={e.name}>{e.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Сотрудник</Label>
                  <Select value={editing.employeeId ?? "__none"} onValueChange={(v) => {
                    const emp = employees.find((x) => x.id === v);
                    setEditing({ ...editing, employeeId: v === "__none" ? null : v, employeeName: emp?.fullName ?? editing.employeeName ?? "" });
                  }}>
                    <SelectTrigger aria-label="Сотрудник" className="h-9 w-full overflow-hidden [&>span]:block [&>span]:truncate"><SelectValue placeholder="— выбрать —" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">—</SelectItem>
                      {employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.fullName}</SelectItem>)}
                      {editing.employeeName && !employees.some((e) => e.id === editing.employeeId) && <SelectItem value={editing.employeeId ?? "__custom"}>{editing.employeeName}</SelectItem>}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Месяц</Label>
                  <Select value={String(editing.month ?? 1)} onValueChange={(v) => setEditing({ ...editing, month: Number(v) })}>
                    <SelectTrigger aria-label="Месяц" className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>{MONTHS_RU.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Год</Label>
                  <Select value={String(editing.year ?? 2026)} onValueChange={(v) => setEditing({ ...editing, year: Number(v) })}>
                    <SelectTrigger aria-label="Год" className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>{[2024, 2025, 2026, 2027, 2028].map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Аванс</p>
                <div className="grid gap-3 sm:grid-cols-4">
                  <div><Label>Начислено</Label><MoneyInput value={editing.advanceAccrued ?? 0} onChange={(v) => applyAccrued("advance", v)} /></div>
                  <div><Label>НДФЛ 13%</Label><MoneyInput value={editing.advanceTax ?? 0} onChange={(v) => setEditing({ ...editing, advanceTax: v })} /></div>
                  <div><Label>Перевод на карту</Label><MoneyInput value={editing.advancePaid ?? 0} onChange={(v) => setEditing({ ...editing, advancePaid: v })} /></div>
                  <div><Label>Дата перевода</Label><Input type="date" value={editing.advancePaidDate ?? ""} onChange={(e) => setEditing({ ...editing, advancePaidDate: e.target.value || null })} className="h-9" /></div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Остаток зарплаты</p>
                <div className="grid gap-3 sm:grid-cols-4">
                  <div><Label>Начислено</Label><MoneyInput value={editing.salaryAccrued ?? 0} onChange={(v) => applyAccrued("salary", v)} /></div>
                  <div><Label>НДФЛ 13%</Label><MoneyInput value={editing.salaryTax ?? 0} onChange={(v) => setEditing({ ...editing, salaryTax: v })} /></div>
                  <div><Label>Перевод на карту</Label><MoneyInput value={editing.salaryPaid ?? 0} onChange={(v) => setEditing({ ...editing, salaryPaid: v })} /></div>
                  <div><Label>Дата перевода</Label><Input type="date" value={editing.salaryPaidDate ?? ""} onChange={(e) => setEditing({ ...editing, salaryPaidDate: e.target.value || null })} className="h-9" /></div>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-sm">
                <span className="text-slate-600">Итого переведено (аванс + остаток):</span>
                <span className="font-semibold text-emerald-800">{formatMoney((editing.advancePaid ?? 0) + (editing.salaryPaid ?? 0))} ₽</span>
              </div>

              <div><Label>Примечание</Label><Input value={editing.note ?? ""} onChange={(e) => setEditing({ ...editing, note: e.target.value })} /></div>
              {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>Отмена</Button>
                <Button type="button" disabled={busy || !editing.employeeName?.trim()} onClick={() => void save()}>Сохранить</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
