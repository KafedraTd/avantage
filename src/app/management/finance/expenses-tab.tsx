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

export type ExpenseRow = {
  id: string;
  amount: number;
  category: string;
  invoice: string;
  invoiceDate: string | null;
  supplier: string;
  dueDate: string | null;
  paymentDate: string | null;
  paymentMethod: string;
  note: string;
};

const STANDARD_CATEGORIES = ["Расходы по ДТ", "Зарплата сотрудникам"];
const MONTHS_RU = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

function fmtDate(d: string | null): string {
  if (!d) return "—";
  return d.split("-").reverse().join(".");
}

type ViewMode = "kanban" | "table" | "charts";

export function ExpensesTab({ counterparties }: { counterparties: { id: string; name: string }[] }) {
  const [rows, setRows] = useState<ExpenseRow[]>([]);
  const [accountant, setAccountant] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [editing, setEditing] = useState<Partial<ExpenseRow> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [groupMode, setGroupMode] = useState("none");
  const [chartFrom, setChartFrom] = useState("");
  const [chartTo, setChartTo] = useState("");

  async function load() {
    const response = await fetch("/api/management/finance/expenses", { cache: "no-store" }).catch(() => null);
    if (response?.ok) {
      const data = await response.json() as { rows?: ExpenseRow[]; accountant?: boolean };
      setRows(data.rows ?? []);
      setAccountant(Boolean(data.accountant));
    }
  }

  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => rows.filter((r) => {
    if (categoryFilter && r.category !== categoryFilter) return false;
    if (supplierFilter && r.supplier !== supplierFilter) return false;
    if (methodFilter && r.paymentMethod !== methodFilter) return false;
    return true;
  }), [rows, categoryFilter, supplierFilter, methodFilter]);

  const categoryOptions = useMemo(() => [...new Set([...STANDARD_CATEGORIES, ...rows.map((r) => r.category).filter(Boolean)])], [rows]);
  const supplierOptions = useMemo(() => [...new Set(rows.map((r) => r.supplier).filter(Boolean))].sort(), [rows]);

  const groupKey = (r: ExpenseRow): string => {
    if (groupMode === "category") return r.category || "Без статьи";
    if (groupMode === "supplier") return r.supplier || "Без поставщика";
    const d = r.paymentDate ?? r.dueDate;
    if (!d) return "Без даты";
    if (groupMode === "paydate-day") return d;
    if (groupMode === "paydate-month") return d.slice(0, 7);
    if (groupMode === "paydate-year") return d.slice(0, 4);
    return "";
  };
  const groupLabel = (key: string): string => {
    if (!key || key === "Без даты" || key === "Без статьи" || key === "Без поставщика") return key;
    if (groupMode === "paydate-day") return fmtDate(key);
    if (groupMode === "paydate-month") {
      const [y, m] = key.split("-");
      return `${MONTHS_RU[Number(m) - 1]} ${y}`;
    }
    return key;
  };
  const grouped = useMemo(() => {
    if (groupMode === "none") return null;
    const map = new Map<string, ExpenseRow[]>();
    for (const r of filtered) {
      const key = groupKey(r);
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered, groupMode]);

  async function save() {
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      const payload = {
        amount: editing.amount ?? 0,
        category: (editing.category ?? "").trim(),
        invoice: editing.invoice ?? "",
        invoiceDate: editing.invoiceDate ?? null,
        supplier: editing.supplier ?? "",
        dueDate: editing.dueDate ?? null,
        paymentDate: editing.paymentDate ?? null,
        paymentMethod: editing.paymentMethod ?? "безналичный",
        note: editing.note ?? "",
      };
      const response = editing.id
        ? await fetch("/api/management/finance/expenses", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editing.id, data: payload }) })
        : await fetch("/api/management/finance/expenses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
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
    if (!window.confirm("Удалить запись расхода?")) return;
    await fetch(`/api/management/finance/expenses?id=${id}`, { method: "DELETE" }).catch(() => null);
    await load();
  }

  const openNew = () => setEditing({ amount: 0, category: "", invoice: "", supplier: "", dueDate: null, paymentDate: null, paymentMethod: "безналичный", note: "" });

  const tableRow = (r: ExpenseRow) => (
    <tr key={r.id} className="cursor-pointer border-t border-slate-100 align-top hover:bg-blue-50/40" onClick={() => setEditing({ ...r })}>
      <td className="max-w-[220px] px-2 py-2 text-slate-700"><span className="line-clamp-2">{r.category}</span></td>
      <td className="px-2 py-2 text-right font-semibold text-slate-900">{formatMoney(r.amount)}</td>
      <td className="max-w-[160px] px-2 py-2 text-slate-600"><span className="line-clamp-2">{r.invoice ? `${r.invoice}${r.invoiceDate ? ` от ${fmtDate(r.invoiceDate)}` : ""}` : "—"}</span></td>
      <td className="max-w-[200px] px-2 py-2 text-slate-600"><span className="line-clamp-2">{r.supplier || "—"}</span></td>
      <td className="px-2 py-2 text-slate-600">{fmtDate(r.dueDate)}</td>
      <td className="px-2 py-2 text-slate-600">{fmtDate(r.paymentDate)}</td>
      <td className="px-2 py-2"><span className={cn("rounded px-1.5 py-0.5 text-[10px] font-medium", r.paymentMethod === "наличный" ? "bg-amber-50 text-amber-800" : "bg-blue-50 text-blue-700")}>{r.paymentMethod}</span></td>
      <td className="max-w-[180px] px-2 py-2 text-slate-500"><span className="line-clamp-2">{r.note || ""}</span></td>
      <td className="px-2 py-2 text-right">
        <button type="button" aria-label="Удалить" onClick={(e) => { e.stopPropagation(); void remove(r.id); }} className="cursor-pointer text-slate-300 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
      </td>
    </tr>
  );

  const tableHead = (
    <tr className="text-left text-[10px] uppercase tracking-wide text-slate-400">
      <th className="px-2 py-2">Статья расходов</th>
      <th className="px-2 py-2 text-right">Сумма, руб.</th>
      <th className="px-2 py-2">Вх. счёт</th>
      <th className="px-2 py-2">Поставщик</th>
      <th className="px-2 py-2">Срок оплаты</th>
      <th className="px-2 py-2">Дата платежа</th>
      <th className="px-2 py-2">Способ оплаты</th>
      <th className="px-2 py-2">Примечание</th>
      <th className="px-2 py-2" />
    </tr>
  );

  const totalFiltered = filtered.reduce((a, r) => a + r.amount, 0);

  const chartData = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filtered) {
      const d = r.paymentDate ?? r.dueDate;
      if (!d) continue;
      if (chartFrom && d < chartFrom) continue;
      if (chartTo && d > chartTo) continue;
      const key = d.slice(0, 7);
      map.set(key, (map.get(key) ?? 0) + r.amount);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered, chartFrom, chartTo]);
  const chartMax = Math.max(1, ...chartData.map(([, v]) => v));

  const kanbanColumns = useMemo(() => {
    const map = new Map<string, ExpenseRow[]>();
    for (const r of filtered) {
      const key = r.category || "Без статьи";
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2 pb-1">
        <select aria-label="Фильтр по статье" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="h-8 max-w-[200px] cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs">
          <option value="">Все статьи</option>
          {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select aria-label="Фильтр по поставщику" value={supplierFilter} onChange={(e) => setSupplierFilter(e.target.value)} className="h-8 max-w-[200px] cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs">
          <option value="">Все поставщики</option>
          {supplierOptions.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select aria-label="Фильтр по способу оплаты" value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs">
          <option value="">Любой способ</option>
          <option value="безналичный">безналичный</option>
          {!accountant && <option value="наличный">наличный</option>}
        </select>
        <select aria-label="Группировка" value={groupMode} onChange={(e) => setGroupMode(e.target.value)} className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs">
          <option value="none">Без группировки</option>
          <option value="category">По статьям</option>
          <option value="supplier">По поставщикам</option>
          <option value="paydate-day">Дата платежа: по дням</option>
          <option value="paydate-month">Дата платежа: по месяцам</option>
          <option value="paydate-year">Дата платежа: по годам</option>
        </select>
        <span className="text-xs text-slate-500">Итого: <b className="text-slate-800">{formatMoney(totalFiltered)} ₽</b></span>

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
                    <td colSpan={9} className="px-2 py-1.5 text-[11px] font-semibold text-slate-600">{groupLabel(key)} · {list.length} · {formatMoney(list.reduce((a, r) => a + r.amount, 0))} ₽</td>
                  </tr>
                  {list.map(tableRow)}
                </>
              )) : filtered.map(tableRow)}
              {!filtered.length && <tr><td colSpan={9} className="px-3 py-8 text-center text-slate-400">Нет записей — добавьте первую кнопкой «Запись»</td></tr>}
            </tbody>
            {filtered.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-semibold">
                  <td colSpan={9} className="px-2 py-2 text-slate-700">Итого по выборке: <b>{formatMoney(totalFiltered)} ₽</b></td>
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
              <p className="mb-2 px-1 text-xs font-semibold text-slate-600 line-clamp-2" title={key}>{key} · {formatMoney(list.reduce((a, r) => a + r.amount, 0))} ₽</p>
              <div className="space-y-2">
                {list.map((r) => (
                  <div key={r.id} onClick={() => setEditing({ ...r })} className="cursor-pointer rounded-lg border border-slate-200 bg-white p-2.5 shadow-xs transition hover:border-blue-300 hover:shadow-md">
                    <p className="text-xs font-semibold text-slate-900">{formatMoney(r.amount)} ₽</p>
                    <p className="text-[11px] text-slate-500 line-clamp-2">{r.supplier || "—"}{r.invoice ? ` · сч. ${r.invoice}${r.invoiceDate ? ` от ${fmtDate(r.invoiceDate)}` : ""}` : ""}</p>
                    <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-500">
                      <span className={cn("rounded px-1 py-0.5 font-medium", r.paymentMethod === "наличный" ? "bg-amber-50 text-amber-800" : "bg-blue-50 text-blue-700")}>{r.paymentMethod}</span>
                      {r.paymentDate && <span>{fmtDate(r.paymentDate)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {!kanbanColumns.length && <p className="px-3 py-8 text-sm text-slate-400">Нет записей</p>}
        </div>
      )}

      {viewMode === "charts" && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Расходы по месяцам (дата платежа)</p>
            <span className="flex items-center gap-1 text-xs text-slate-500">
              Период <Input type="date" aria-label="Период диаграммы: с" value={chartFrom} onChange={(e) => setChartFrom(e.target.value)} className="h-8 w-[9.2rem] text-xs [&::-webkit-calendar-picker-indicator]:ml-[5px]" />
              — <Input type="date" aria-label="Период диаграммы: по" value={chartTo} onChange={(e) => setChartTo(e.target.value)} className="h-8 w-[9.2rem] text-xs [&::-webkit-calendar-picker-indicator]:ml-[5px]" />
              {(chartFrom || chartTo) && <button type="button" onClick={() => { setChartFrom(""); setChartTo(""); }} className="cursor-pointer text-slate-400 hover:text-slate-700">×</button>}
            </span>
          </div>
          <div className="flex h-48 items-end gap-2 overflow-x-auto">
            {chartData.map(([key, value]) => (
              <div key={key} className="flex w-16 shrink-0 flex-col items-center gap-1">
                <span className="text-[10px] font-medium text-slate-600">{formatMoney(value)}</span>
                <div className="w-10 rounded-t bg-rose-400/80" style={{ height: `${Math.max(2, (value / chartMax) * 150)}px` }} />
                <span className="text-[10px] text-slate-500">{MONTHS_RU[Number(key.split("-")[1]) - 1]} {key.split("-")[0].slice(2)}</span>
              </div>
            ))}
            {!chartData.length && <p className="text-sm text-slate-400">Нет данных</p>}
          </div>
        </div>
      )}

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>{editing?.id ? "Запись расхода" : "Новая запись расхода"}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-3 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Статья расходов</Label>
                  <Select value={editing.category && categoryOptions.includes(editing.category) ? editing.category : "__none"} onValueChange={(v) => {
                    if (v === "__new") setEditing({ ...editing, category: " " });
                    else setEditing({ ...editing, category: v === "__none" ? "" : v });
                  }}>
                    <SelectTrigger aria-label="Статья расходов" className="h-9 w-full overflow-hidden [&>span]:block [&>span]:truncate"><SelectValue placeholder="— выбрать —" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">—</SelectItem>
                      {categoryOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                      <SelectItem value="__new">+ Новая статья…</SelectItem>
                    </SelectContent>
                  </Select>
                  {editing.category !== undefined && !categoryOptions.includes(editing.category ?? "") && (editing.category ?? "") !== "" && (
                    <Input autoFocus value={(editing.category ?? "").trim()} onChange={(e) => setEditing({ ...editing, category: e.target.value || " " })} placeholder="Название новой статьи" className="mt-1 h-8 text-xs" />
                  )}
                </div>
                <div><Label>Сумма, руб.</Label><MoneyInput value={editing.amount ?? 0} onChange={(v) => setEditing({ ...editing, amount: v })} /></div>
                <div><Label>Вх. счёт — номер</Label><Input value={editing.invoice ?? ""} onChange={(e) => setEditing({ ...editing, invoice: e.target.value })} placeholder="398" /></div>
                <div><Label>Вх. счёт — дата</Label><Input type="date" value={editing.invoiceDate ?? ""} onChange={(e) => setEditing({ ...editing, invoiceDate: e.target.value || null })} className="h-9 w-full" /></div>
                <div>
                  <Label>Поставщик услуг</Label>
                  <Select value={editing.supplier || "__none"} onValueChange={(v) => setEditing({ ...editing, supplier: v === "__none" ? "" : v })}>
                    <SelectTrigger aria-label="Поставщик услуг" className="h-9 w-full overflow-hidden [&>span]:block [&>span]:truncate"><SelectValue placeholder="— выбрать —" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">—</SelectItem>
                      {counterparties.map((c) => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}
                      {editing.supplier && !counterparties.some((c) => c.name === editing.supplier) && <SelectItem value={editing.supplier}>{editing.supplier}</SelectItem>}
                    </SelectContent>
                  </Select>
                </div>
                <div><Label>Срок оплаты счёта</Label><Input type="date" value={editing.dueDate ?? ""} onChange={(e) => setEditing({ ...editing, dueDate: e.target.value || null })} className="h-9" /></div>
                <div><Label>Дата платежа</Label><Input type="date" value={editing.paymentDate ?? ""} onChange={(e) => setEditing({ ...editing, paymentDate: e.target.value || null })} className="h-9" /></div>
                <div>
                  <Label>Способ оплаты</Label>
                  <Select value={editing.paymentMethod ?? "безналичный"} onValueChange={(v) => setEditing({ ...editing, paymentMethod: v })}>
                    <SelectTrigger aria-label="Способ оплаты" className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="безналичный">безналичный</SelectItem>
                      {!accountant && <SelectItem value="наличный">наличный</SelectItem>}
                    </SelectContent>
                  </Select>
                  {accountant && <p className="mt-1 text-[10px] text-slate-400">Наличные платежи недоступны бухгалтеру</p>}
                </div>
                <div><Label>Примечание</Label><Input value={editing.note ?? ""} onChange={(e) => setEditing({ ...editing, note: e.target.value })} /></div>
              </div>
              {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>Отмена</Button>
                <Button type="button" disabled={busy || !(editing.category ?? "").trim()} onClick={() => void save()}>Сохранить</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
