"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Plus, Trash2, Users } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRequireAuth } from "@/lib/use-auth";
import { cn } from "@/lib/utils";
import {
  VACATION_KINDS,
  VACATION_STATUSES,
  type HrEmployeeItem,
  type HrVacationItem,
  type HrVacationStatus,
} from "@/lib/finance";

const MONTHS_RU = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"];

const STATUS_BADGE: Record<HrVacationStatus, string> = {
  "Запланирован": "bg-slate-100 text-slate-700",
  "Согласован": "bg-blue-100 text-blue-700",
  "В отпуске": "bg-emerald-100 text-emerald-700",
  "Завершён": "bg-slate-200 text-slate-600",
  "Отменён": "bg-rose-100 text-rose-700",
};

function daysBetween(start: string, end: string): number {
  const s = new Date(`${start}T00:00:00Z`).getTime();
  const e = new Date(`${end}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  return Math.round((e - s) / 86_400_000) + 1;
}

export default function ManagementHrPage() {
  const { user, loading } = useRequireAuth();
  const [tab, setTab] = useState<"vacations" | "employees">("vacations");
  const [year, setYear] = useState<number>(() => new Date().getFullYear());
  const [employees, setEmployees] = useState<HrEmployeeItem[]>([]);
  const [vacations, setVacations] = useState<HrVacationItem[]>([]);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [empForm, setEmpForm] = useState({ id: "", fullName: "", position: "", contacts: "", note: "" });
  const [vacForm, setVacForm] = useState({
    id: "",
    employeeId: "",
    startDate: "",
    endDate: "",
    kind: "Ежегодный",
    status: "Запланирован" as HrVacationStatus,
    note: "",
  });

  const loadAll = useCallback(async () => {
    if (!user) return;
    const res = await fetch("/api/management/hr", { cache: "no-store" });
    if (res.status === 403) {
      setForbidden(true);
      setError(null);
      return;
    }
    setForbidden(false);
    if (!res.ok) {
      setError("Не удалось загрузить данные раздела Кадры");
      return;
    }
    const data = await res.json();
    setEmployees(data.employees ?? []);
    setVacations(data.vacations ?? []);
    setError(null);
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const yearVacations = useMemo(
    () => vacations.filter((v) => v.startDate.startsWith(String(year)) || v.endDate.startsWith(String(year))),
    [vacations, year],
  );

  async function saveEmployee(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const data = { fullName: empForm.fullName, position: empForm.position, contacts: empForm.contacts, note: empForm.note };
    const res = await fetch("/api/management/hr", {
      method: empForm.id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(empForm.id ? { kind: "employee", id: empForm.id, data } : { kind: "employee", data }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(out.error ?? "Не удалось сохранить сотрудника");
      return;
    }
    setEmpForm({ id: "", fullName: "", position: "", contacts: "", note: "" });
    await loadAll();
  }

  async function saveVacation(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const data = {
      employeeId: vacForm.employeeId,
      startDate: vacForm.startDate,
      endDate: vacForm.endDate,
      kind: vacForm.kind,
      status: vacForm.status,
      note: vacForm.note,
    };
    const res = await fetch("/api/management/hr", {
      method: vacForm.id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(vacForm.id ? { kind: "vacation", id: vacForm.id, data } : { kind: "vacation", data }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(out.error ?? "Не удалось сохранить отпуск");
      return;
    }
    setVacForm({ id: "", employeeId: "", startDate: "", endDate: "", kind: "Ежегодный", status: "Запланирован", note: "" });
    await loadAll();
  }

  async function changeStatus(id: string, status: HrVacationStatus) {
    setVacations((prev) => prev.map((v) => (v.id === id ? { ...v, status } : v)));
    await fetch("/api/management/hr", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "vacation", id, data: { status } }),
    });
  }

  async function removeItem(kind: "employee" | "vacation", id: string) {
    if (!window.confirm("Удалить запись?")) return;
    const res = await fetch("/api/management/hr", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, id }),
    });
    if (res.ok) await loadAll();
  }

  if (loading || !user) return <LoadingScreen />;

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-[1500px] p-4 md:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Управление</p>
            <h1 className="text-2xl font-bold text-slate-900">Кадры (отпуска)</h1>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-white p-1">
              <button type="button" onClick={() => setTab("vacations")} className={cn("flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium", tab === "vacations" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100")}>
                <CalendarDays className="h-4 w-4" /> Отпуска ({vacations.length})
              </button>
              <button type="button" onClick={() => setTab("employees")} className={cn("flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium", tab === "employees" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100")}>
                <Users className="h-4 w-4" /> Сотрудники ({employees.length})
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-3 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="cursor-pointer text-xs underline">Скрыть</button>
          </div>
        )}

        {forbidden ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
            <p className="font-semibold">Нет доступа к разделу «Кадры (отпуска)»</p>
            <p className="mt-1 text-amber-800">Раздел «Управление» открыт только для руководителей и администраторов компании.</p>
          </div>
        ) : tab === "vacations" ? (
          <div className="space-y-4">
            {/* Year calendar matrix */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">График отпусков на {year} год</h2>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="outline" onClick={() => setYear((y) => y - 1)}>← {year - 1}</Button>
                  <Button size="sm" variant="outline" onClick={() => setYear((y) => y + 1)}>{year + 1} →</Button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-slate-50 text-[11px] text-slate-500">
                    <tr>
                      <th className="px-2 py-1.5 min-w-[160px]">Сотрудник</th>
                      {MONTHS_RU.map((m) => <th key={m} className="px-1.5 py-1.5 text-center">{m}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {employees.map((emp) => {
                      const empVacs = yearVacations.filter((v) => v.employeeId === emp.id && v.status !== "Отменён");
                      return (
                        <tr key={emp.id}>
                          <td className="px-2 py-2 font-medium text-slate-800">{emp.fullName}</td>
                          {MONTHS_RU.map((_, monthIdx) => {
                            const mStart = `${year}-${String(monthIdx + 1).padStart(2, "0")}-01`;
                            const mEnd = `${year}-${String(monthIdx + 1).padStart(2, "0")}-31`;
                            const hit = empVacs.find((v) => v.startDate <= mEnd && v.endDate >= mStart);
                            return (
                              <td key={monthIdx} className="px-1 py-1.5 text-center">
                                {hit ? (
                                  <span title={`${hit.startDate} — ${hit.endDate} (${hit.kind}, ${hit.status})`} className={cn("inline-block w-full rounded px-1 py-0.5 text-[10px] font-medium", STATUS_BADGE[hit.status])}>
                                    {daysBetween(hit.startDate, hit.endDate)}д
                                  </span>
                                ) : <span className="text-slate-200">·</span>}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                    {employees.length === 0 && (
                      <tr><td colSpan={13} className="px-4 py-6 text-center text-slate-400">Добавьте сотрудников на вкладке «Сотрудники», чтобы планировать отпуска</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Form + list */}
            <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
              <form onSubmit={saveVacation} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-900">{vacForm.id ? "Редактировать отпуск" : "Добавить отпуск"}</h3>
                <div>
                  <Label>Сотрудник *</Label>
                  <select required value={vacForm.employeeId} onChange={(e) => setVacForm({ ...vacForm, employeeId: e.target.value })} className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-sm">
                    <option value="">— выберите сотрудника —</option>
                    {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}{e.position ? ` (${e.position})` : ""}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div><Label>Начало *</Label><Input required type="date" value={vacForm.startDate} onChange={(e) => setVacForm({ ...vacForm, startDate: e.target.value })} /></div>
                  <div><Label>Окончание *</Label><Input required type="date" value={vacForm.endDate} onChange={(e) => setVacForm({ ...vacForm, endDate: e.target.value })} /></div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Вид</Label>
                    <select value={vacForm.kind} onChange={(e) => setVacForm({ ...vacForm, kind: e.target.value })} className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
                      {VACATION_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                    </select>
                  </div>
                  <div>
                    <Label>Статус</Label>
                    <select value={vacForm.status} onChange={(e) => setVacForm({ ...vacForm, status: e.target.value as HrVacationStatus })} className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
                      {VACATION_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                </div>
                <div><Label>Примечание</Label><Input value={vacForm.note} onChange={(e) => setVacForm({ ...vacForm, note: e.target.value })} /></div>
                <div className="flex gap-2">
                  <Button type="submit" className="flex-1"><Plus className="mr-1.5 h-4 w-4" /> {vacForm.id ? "Сохранить" : "Добавить"}</Button>
                  {vacForm.id && <Button type="button" variant="outline" onClick={() => setVacForm({ id: "", employeeId: "", startDate: "", endDate: "", kind: "Ежегодный", status: "Запланирован", note: "" })}>Отмена</Button>}
                </div>
              </form>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Сотрудник</th>
                      <th className="px-3 py-2">Период</th>
                      <th className="px-3 py-2 text-center">Дней</th>
                      <th className="px-3 py-2">Вид</th>
                      <th className="px-3 py-2">Статус</th>
                      <th className="px-3 py-2 w-16" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {vacations.map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {v.employeeName}
                          {v.employeePosition ? <span className="block text-[10px] font-normal text-slate-400">{v.employeePosition}</span> : null}
                        </td>
                        <td className="px-3 py-2 font-mono">{v.startDate} — {v.endDate}</td>
                        <td className="px-3 py-2 text-center font-semibold">{daysBetween(v.startDate, v.endDate)}</td>
                        <td className="px-3 py-2">{v.kind}</td>
                        <td className="px-3 py-2">
                          <select
                            value={v.status}
                            onChange={(e) => void changeStatus(v.id, e.target.value as HrVacationStatus)}
                            className={cn("cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-semibold", STATUS_BADGE[v.status])}
                          >
                            {VACATION_STATUSES.map((s) => <option key={s} value={s} className="bg-white text-slate-800">{s}</option>)}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button type="button" onClick={() => void removeItem("vacation", v.id)} className="cursor-pointer text-rose-600 hover:text-rose-800" title="Удалить">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {vacations.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Записей об отпусках пока нет</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
            <form onSubmit={saveEmployee} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900">{empForm.id ? "Редактировать сотрудника" : "Новый сотрудник"}</h3>
              <div><Label>ФИО *</Label><Input required value={empForm.fullName} onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })} placeholder="Иванов Иван Иванович" /></div>
              <div><Label>Должность</Label><Input value={empForm.position} onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })} placeholder="Декларант" /></div>
              <div><Label>Контакты</Label><Input value={empForm.contacts} onChange={(e) => setEmpForm({ ...empForm, contacts: e.target.value })} /></div>
              <div><Label>Примечание</Label><Input value={empForm.note} onChange={(e) => setEmpForm({ ...empForm, note: e.target.value })} /></div>
              <div className="flex gap-2">
                <Button type="submit" className="flex-1">{empForm.id ? "Сохранить" : "Добавить"}</Button>
                {empForm.id && <Button type="button" variant="outline" onClick={() => setEmpForm({ id: "", fullName: "", position: "", contacts: "", note: "" })}>Отмена</Button>}
              </div>
            </form>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr><th className="px-3 py-2">ФИО</th><th className="px-3 py-2">Должность</th><th className="px-3 py-2">Контакты</th><th className="px-3 py-2 w-24" /></tr>
                </thead>
                <tbody className="divide-y">
                  {employees.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-medium text-slate-900">{e.fullName}</td>
                      <td className="px-3 py-2 text-slate-600">{e.position || "—"}</td>
                      <td className="px-3 py-2 text-slate-600">{e.contacts || "—"}</td>
                      <td className="px-3 py-2 text-right">
                        <button type="button" onClick={() => setEmpForm({ id: e.id, fullName: e.fullName, position: e.position, contacts: e.contacts, note: e.note })} className="mr-2 cursor-pointer text-blue-600 hover:underline">Изм.</button>
                        <button type="button" onClick={() => void removeItem("employee", e.id)} className="cursor-pointer text-rose-600 hover:underline">Удал.</button>
                      </td>
                    </tr>
                  ))}
                  {employees.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">Сотрудников пока нет</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
