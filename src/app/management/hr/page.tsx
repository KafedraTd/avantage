"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Activity, CalendarDays, Plus, Trash2, Users } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRequireAuth } from "@/lib/use-auth";
import { cn } from "@/lib/utils";
import {
  formatDateRu,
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

const GANTT_BAR: Record<HrVacationStatus, string> = {
  "Запланирован": "bg-slate-400",
  "Согласован": "bg-blue-500",
  "В отпуске": "bg-emerald-500",
  "Завершён": "bg-slate-300",
  "Отменён": "bg-rose-400",
};

function vacationProgress(startDate: string, endDate: string): number {
  const s = new Date(`${startDate}T00:00:00Z`).getTime();
  const e = new Date(`${endDate}T00:00:00Z`).getTime() + 86_400_000;
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 0;
  const now = Date.now();
  if (now <= s) return 0;
  if (now >= e) return 100;
  return Math.round(((now - s) / (e - s)) * 100);
}


function daysPerYear(start: string, end: string): { year: number; days: number }[] {
  const s = new Date(`${start}T00:00:00Z`).getTime();
  const e = new Date(`${end}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return [];
  const result: { year: number; days: number }[] = [];
  let cursor = s;
  while (cursor <= e) {
    const year = new Date(cursor).getUTCFullYear();
    const yearEnd = Date.UTC(year, 11, 31);
    const segmentEnd = Math.min(yearEnd, e);
    result.push({ year, days: Math.round((segmentEnd - cursor) / 86_400_000) + 1 });
    cursor = Date.UTC(year + 1, 0, 1);
  }
  return result;
}

function daysBetween(start: string, end: string): number {
  const s = new Date(`${start}T00:00:00Z`).getTime();
  const e = new Date(`${end}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  return Math.round((e - s) / 86_400_000) + 1;
}

type Directory = { positions: string[]; departments: string[]; roles: string[] };
type UnlinkedUser = { id: string; fullName: string; email: string };
type WorklogEmployee = {
  id: string;
  userId: string;
  fullName: string;
  position: string;
  department: string;
  hrRole: string;
  events: { action: "signin" | "comment" | "task"; at: string }[];
};

function startOfWeek(d: Date): Date {
  const day = new Date(d);
  const diff = (day.getDay() + 6) % 7;
  day.setDate(day.getDate() - diff);
  day.setHours(0, 0, 0, 0);
  return day;
}

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export default function ManagementHrPage() {
  const { user, loading } = useRequireAuth();
  const [tab, setTab] = useState<"worktime" | "vacations" | "employees">(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "employees" ? "employees" : "vacations");
  const [year, setYear] = useState<number>(() => new Date().getFullYear());
  const [employees, setEmployees] = useState<HrEmployeeItem[]>([]);
  const [requesterRole, setRequesterRole] = useState("member");
  const [vacations, setVacations] = useState<HrVacationItem[]>([]);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [directory, setDirectory] = useState<Directory>({ positions: [], departments: [], roles: [] });
  const [unlinkedUsers, setUnlinkedUsers] = useState<UnlinkedUser[]>([]);
  const emptyEmpForm = { id: "", lastName: "", firstName: "", middleName: "", position: "", department: "", hrRole: "", phone: "", email: "", note: "" };

  const [empForm, setEmpForm] = useState(emptyEmpForm);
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
    if (data.requesterRole) setRequesterRole(data.requesterRole);
    setVacations(data.vacations ?? []);
    setDirectory(data.directory ?? { positions: [], departments: [], roles: [] });
    setUnlinkedUsers(data.unlinkedUsers ?? []);
    setError(null);
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const [chartMode, setChartMode] = useState<"table" | "gantt">("table");

  const monthColumns = useMemo(() => {
    let maxY = year;
    let maxM = 11;
    for (const v of vacations) {
      if (v.status === "Отменён") continue;
      const end = new Date(`${v.endDate}T00:00:00Z`);
      if (Number.isNaN(end.getTime())) continue;
      const ey = end.getUTCFullYear();
      const em = end.getUTCMonth();
      if (ey > maxY || (ey === maxY && em > maxM)) {
        maxY = ey;
        maxM = em;
      }
    }
    const cols: { y: number; m: number }[] = [];
    let y = year;
    let m = 0;
    while ((y < maxY || (y === maxY && m <= maxM)) && cols.length < 60) {
      cols.push({ y, m });
      m += 1;
      if (m > 11) { m = 0; y += 1; }
    }
    return cols;
  }, [vacations, year]);

  const timeline = useMemo(() => {
    const start = Date.UTC(year, 0, 1);
    const last = monthColumns[monthColumns.length - 1] ?? { y: year, m: 11 };
    const end = Date.UTC(last.y, last.m + 1, 1);
    return { start, end, span: end - start };
  }, [year, monthColumns]);

  const allYearVacations = useMemo(
    () => vacations.filter((v) => v.status !== "Отменён" && v.endDate >= `${year}-01-01` && v.startDate <= `${timeline.end ? new Date(timeline.end).toISOString().slice(0, 10) : `${year}-12-31`}`),
    [vacations, year, timeline],
  );

  async function saveEmployee(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!empForm.lastName.trim() && !empForm.firstName.trim()) {
      setError("Укажите хотя бы фамилию или имя сотрудника");
      return;
    }
    const data = { lastName: empForm.lastName, firstName: empForm.firstName, middleName: empForm.middleName, position: empForm.position, department: empForm.department, hrRole: empForm.hrRole, phone: empForm.phone, email: empForm.email, note: empForm.note };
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
    setEmpForm(emptyEmpForm);
    await loadAll();
  }

  const [dirInputs, setDirInputs] = useState({ position: "", department: "", role: "" });

  async function editDirectory(kind: "position" | "department" | "role", action: "add" | "remove", value: string) {
    setError(null);
    const res = await fetch("/api/management/hr/directories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, action, value }),
    });
    if (!res.ok) {
      setError("Не удалось обновить справочник");
      return;
    }
    setDirInputs((cur) => ({ ...cur, [kind]: "" }));
    await loadAll();
  }

  async function toggleAdmin(emp: HrEmployeeItem) {
    if (!emp.userId) return;
    const next = emp.companyRole === "admin" ? "member" : "admin";
    const res = await fetch("/api/management/hr/company-role", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: emp.userId, role: next }),
    });
    if (!res.ok) {
      setError("Не удалось изменить доступ к управлению");
      return;
    }
    await loadAll();
  }

  async function linkUserToEmployee(linkedUser: UnlinkedUser) {
    setError(null);
    const res = await fetch("/api/management/hr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "employee", data: (() => {
      const words = linkedUser.fullName.trim().split(/\s+/).filter(Boolean);
      return { lastName: words[0] ?? "", firstName: words[1] ?? "", middleName: words.slice(2).join(" "), email: linkedUser.email };
    })() }),
    });
    if (!res.ok) {
      setError("Не удалось создать карточку сотрудника");
      return;
    }
    const out = await res.json();
    await fetch("/api/management/hr", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "employee", id: out.item.id, data: { userId: linkedUser.id } }),
    });
    await loadAll();
  }

  async function uploadPhoto(employeeId: string, file: File) {
    setError(null);
    const formData = new FormData();
    formData.append("employeeId", employeeId);
    formData.append("file", file);
    const res = await fetch("/api/management/hr/photo", { method: "POST", body: formData });
    if (!res.ok) {
      const out = await res.json().catch(() => ({}));
      setError(out.error ?? "Не удалось загрузить фото");
      return;
    }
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
            <h1 className="text-2xl font-bold text-slate-900">Кадры</h1>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-white p-1">
              <button type="button" onClick={() => setTab("worktime")} className={cn("flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium", tab === "worktime" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100")}>
                <Activity className="h-4 w-4" /> Рабочее время
              </button>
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
                <div className="flex items-center gap-2">
                  <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                    <button type="button" onClick={() => setChartMode("table")} className={cn("cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium", chartMode === "table" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100")}>Таблица</button>
                    <button type="button" onClick={() => setChartMode("gantt")} className={cn("cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium", chartMode === "gantt" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100")}>Диаграмма</button>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="outline" onClick={() => setYear((y) => y - 1)}>← {year - 1}</Button>
                    <Button size="sm" variant="outline" onClick={() => setYear((y) => y + 1)}>{year + 1} →</Button>
                  </div>
                </div>
              </div>
              {chartMode === "gantt" ? (
                <div className="overflow-x-auto">
                  <div className="min-w-[640px]">
                    <div className="flex border-b text-[11px] text-slate-500">
                      <div className="w-40 shrink-0 px-2 py-1.5">Сотрудник</div>
                      <div className="relative flex-1">
                        {monthColumns.map((col) => {
                          const tick = Date.UTC(col.y, col.m, 1);
                          const left = ((tick - timeline.start) / timeline.span) * 100;
                          return (
                            <span key={`${col.y}-${col.m}`} className="absolute top-1.5 whitespace-nowrap" style={{ left: `${left}%` }}>
                              {MONTHS_RU[col.m]}{col.y !== year ? ` ${String(col.y).slice(2)}` : ""}
                            </span>
                          );
                        })}
                        <div className="h-7" />
                      </div>
                    </div>
                    <div className="divide-y">
                      {employees.map((emp) => {
                        const empVacs = allYearVacations.filter((v) => v.employeeId === emp.id);
                        return (
                          <div key={emp.id} className="flex items-center py-1">
                            <div className="w-40 shrink-0 truncate px-2 text-xs font-medium text-slate-800">{emp.shortName ?? emp.fullName}</div>
                            <div className="relative h-5 flex-1">
                              {monthColumns.map((col) => {
                                const tick = Date.UTC(col.y, col.m, 1);
                                const left = ((tick - timeline.start) / timeline.span) * 100;
                                return <div key={`${col.y}-${col.m}`} className="absolute inset-y-0 border-l border-slate-100" style={{ left: `${left}%` }} />;
                              })}
                              {empVacs.map((v) => {
                                const s = Math.max(new Date(`${v.startDate}T00:00:00Z`).getTime(), timeline.start);
                                const e = Math.min(new Date(`${v.endDate}T00:00:00Z`).getTime() + 86_400_000, timeline.end);
                                if (e <= s) return null;
                                const left = ((s - timeline.start) / timeline.span) * 100;
                                const width = ((e - s) / timeline.span) * 100;
                                return (
                                  <div
                                    key={v.id}
                                    title={`${formatDateRu(v.startDate)} — ${formatDateRu(v.endDate)} (${v.kind}, ${v.status})`}
                                    className={cn("absolute top-0.5 h-4 rounded", GANTT_BAR[v.status])}
                                    style={{ left: `${left}%`, width: `${Math.max(width, 0.8)}%` }}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                      {employees.length === 0 && (
                        <div className="px-4 py-6 text-center text-xs text-slate-400">Добавьте сотрудников на вкладке «Сотрудники», чтобы планировать отпуска</div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-slate-50 text-[11px] text-slate-500">
                    <tr>
                      <th className="px-2 py-1.5 min-w-[160px]">Сотрудник</th>
                      {monthColumns.map((col) => <th key={`${col.y}-${col.m}`} className="px-1.5 py-1.5 text-center whitespace-nowrap">{MONTHS_RU[col.m]}{col.y !== year ? ` ${String(col.y).slice(2)}` : ""}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {employees.map((emp) => {
                      const empVacs = vacations.filter((v) => v.employeeId === emp.id && v.status !== "Отменён");
                      return (
                        <tr key={emp.id}>
                          <td className="px-2 py-2 font-medium text-slate-800">{emp.shortName ?? emp.fullName}</td>
                          {monthColumns.map((col) => {
                            const mm = String(col.m + 1).padStart(2, "0");
                            const mStart = `${col.y}-${mm}-01`;
                            const mEnd = `${col.y}-${mm}-${String(new Date(Date.UTC(col.y, col.m + 1, 0)).getUTCDate()).padStart(2, "0")}`;
                            const hits = empVacs.filter((v) => v.startDate <= mEnd && v.endDate >= mStart);
                            const daySet = new Set<string>();
                            for (const v of hits) {
                              const overlapStart = v.startDate > mStart ? v.startDate : mStart;
                              const overlapEnd = v.endDate < mEnd ? v.endDate : mEnd;
                              const cursorD = new Date(`${overlapStart}T00:00:00Z`);
                              const endD = new Date(`${overlapEnd}T00:00:00Z`);
                              while (cursorD <= endD) {
                                daySet.add(cursorD.toISOString().slice(0, 10));
                                cursorD.setUTCDate(cursorD.getUTCDate() + 1);
                              }
                            }
                            const daysInMonth = daySet.size;
                            const hit = hits[0];
                            return (
                              <td key={`${col.y}-${col.m}`} className="px-1 py-1.5 text-center">
                                {hit ? (
                                  <span title={hits.map((v) => `${formatDateRu(v.startDate)} — ${formatDateRu(v.endDate)} (${v.kind}, ${v.status})`).join("; ")} className={cn("inline-block w-full rounded px-1 py-0.5 text-[10px] font-medium", STATUS_BADGE[hit.status])}>
                                    {daysInMonth}д
                                  </span>
                                ) : <span className="text-slate-200">·</span>}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                    {employees.length === 0 && (
                      <tr><td colSpan={monthColumns.length + 1} className="px-4 py-6 text-center text-slate-400">Добавьте сотрудников на вкладке «Сотрудники», чтобы планировать отпуска</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              )}
            </div>

            {/* Form + list */}
            <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
              <form onSubmit={saveVacation} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-900">{vacForm.id ? "Редактировать отпуск" : "Добавить отпуск"}</h3>
                <div>
                  <Label>Сотрудник *</Label>
                  <select required value={vacForm.employeeId} onChange={(e) => setVacForm({ ...vacForm, employeeId: e.target.value })} className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-sm">
                    <option value="">— выберите сотрудника —</option>
                    {employees.map((e) => <option key={e.id} value={e.id}>{e.shortName ?? e.fullName}{e.position ? ` (${e.position})` : ""}</option>)}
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
                        <td className="px-3 py-2 font-mono" style={{ background: `linear-gradient(90deg, rgba(16,185,129,0.25) ${vacationProgress(v.startDate, v.endDate)}%, transparent ${vacationProgress(v.startDate, v.endDate)}%)` }}>
                          {formatDateRu(v.startDate)} — {formatDateRu(v.endDate)}
                          {v.status !== "Отменён" && v.status !== "Завершён" && vacationProgress(v.startDate, v.endDate) > 0 && vacationProgress(v.startDate, v.endDate) < 100 ? (
                            <span className="ml-1 text-[10px] font-semibold text-emerald-700">{vacationProgress(v.startDate, v.endDate)}%</span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-center font-semibold">
                          {(() => {
                            const split = daysPerYear(v.startDate, v.endDate);
                            if (split.length <= 1) return daysBetween(v.startDate, v.endDate);
                            return <span title={split.map(({ year, days }) => `${year}: ${days} дн.`).join("; ")}>
                              {split.map(({ year, days }) => <span key={year} className="block leading-4"><span className="text-[10px] font-normal text-slate-400">{year}</span> {days}</span>)}
                            </span>;
                          })()}
                        </td>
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
        ) : tab === "employees" ? (
          <div className="space-y-4">
            {unlinkedUsers.length > 0 && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                <p className="mb-2 text-sm font-semibold text-blue-900">Участники CRM без карточки сотрудника</p>
                <div className="flex flex-wrap gap-2">
                  {unlinkedUsers.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => void linkUserToEmployee(u)}
                      className="cursor-pointer rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-xs text-blue-800 shadow-xs transition hover:border-blue-400"
                      title={`Создать карточку сотрудника и связать с ${u.email}`}
                    >
                      + {u.fullName} <span className="text-blue-400">({u.email})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-1 text-sm font-semibold text-slate-900">Справочники кадров</h3>
            <p className="mb-3 text-xs text-slate-500">Эти списки используются в выпадающих полях приглашений, участников проектов и карточек сотрудников на всех досках.</p>
            <div className="grid gap-4 sm:grid-cols-3">
              {([
                ["position", "Должности", directory.positions],
                ["department", "Отделы", directory.departments],
                ["role", "Роли", directory.roles],
              ] as const).map(([kind, title, items]) => (
                <div key={kind}>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
                  <div className="mb-2 flex flex-wrap gap-1">
                    {items.map((item) => (
                      <span key={item} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {item}
                        <button type="button" onClick={() => void editDirectory(kind, "remove", item)} className="cursor-pointer text-slate-400 hover:text-rose-600" title={`Удалить «${item}»`}>×</button>
                      </span>
                    ))}
                    {items.length === 0 && <span className="text-[11px] text-slate-400">пусто</span>}
                  </div>
                  <form
                    className="flex gap-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const value = dirInputs[kind].trim();
                      if (value) void editDirectory(kind, "add", value);
                    }}
                  >
                    <Input
                      value={dirInputs[kind]}
                      onChange={(e) => setDirInputs((cur) => ({ ...cur, [kind]: e.target.value }))}
                      placeholder="Новое значение"
                      className="h-7 text-xs"
                    />
                    <Button type="submit" size="sm" variant="outline" className="h-7 px-2 text-xs">+</Button>
                  </form>
                </div>
              ))}
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
            <form onSubmit={saveEmployee} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900">{empForm.id ? "Редактировать сотрудника" : "Новый сотрудник"}</h3>
              <div className="grid grid-cols-3 gap-2">
                <div><Label>Фамилия *</Label><Input value={empForm.lastName} onChange={(e) => setEmpForm({ ...empForm, lastName: e.target.value })} placeholder="Иванов" /></div>
                <div><Label>Имя</Label><Input value={empForm.firstName} onChange={(e) => setEmpForm({ ...empForm, firstName: e.target.value })} placeholder="Иван" /></div>
                <div><Label>Отчество</Label><Input value={empForm.middleName} onChange={(e) => setEmpForm({ ...empForm, middleName: e.target.value })} placeholder="Иванович" /></div>
              </div>
              <div>
                <Label>Должность</Label>
                <select value={empForm.position} onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })} className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
                  <option value="">— не указана —</option>
                  {directory.positions.map((p) => <option key={p} value={p}>{p}</option>)}
                  {empForm.position && !directory.positions.includes(empForm.position) && <option value={empForm.position}>{empForm.position}</option>}
                </select>
              </div>
              <div>
                <Label>Отдел</Label>
                <select value={empForm.department} onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })} className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
                  <option value="">— не указан —</option>
                  {directory.departments.map((d) => <option key={d} value={d}>{d}</option>)}
                  {empForm.department && !directory.departments.includes(empForm.department) && <option value={empForm.department}>{empForm.department}</option>}
                </select>
              </div>
              <div>
                <Label>Роль</Label>
                <select value={empForm.hrRole} onChange={(e) => setEmpForm({ ...empForm, hrRole: e.target.value })} className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
                  <option value="">— не указана —</option>
                  {directory.roles.map((r) => <option key={r} value={r}>{r}</option>)}
                  {empForm.hrRole && !directory.roles.includes(empForm.hrRole) && <option value={empForm.hrRole}>{empForm.hrRole}</option>}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label>Телефон</Label><Input value={empForm.phone} onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })} placeholder="+7 900 000-00-00" /></div>
                <div><Label>Email</Label><Input type="email" value={empForm.email} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} placeholder="ivanov@example.com" /></div>
              </div>
              <div><Label>Примечание</Label><Input value={empForm.note} onChange={(e) => setEmpForm({ ...empForm, note: e.target.value })} /></div>
              <div className="flex gap-2">
                <Button type="submit" className="flex-1">{empForm.id ? "Сохранить" : "Добавить"}</Button>
                {empForm.id && <Button type="button" variant="outline" onClick={() => setEmpForm(emptyEmpForm)}>Отмена</Button>}
              </div>
              <p className="text-[11px] leading-snug text-slate-400">Должность, отдел и роль синхронизируются с участниками проектов и их справочниками в настройках досок.</p>
            </form>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr><th className="px-3 py-2">ФИО</th><th className="px-3 py-2">Должность</th><th className="px-3 py-2">Отдел</th><th className="px-3 py-2">Роль</th><th className="px-3 py-2 text-center">CRM</th><th className="px-3 py-2 w-24" /></tr>
                </thead>
                <tbody className="divide-y">
                  {employees.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-medium text-slate-900">
                        <div className="flex items-center gap-2">
                          <label className="relative inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-blue-100 text-[11px] font-bold text-blue-700" title="Загрузить или заменить фото сотрудника">
                            {e.photoPath ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={`/api/management/hr/photo/${e.id}?v=${e.photoPath}`} alt="" className="h-full w-full object-cover" />
                            ) : (
                              `${(e.lastName ?? "").charAt(0)}${(e.firstName ?? "").charAt(0)}`.toUpperCase() || "?"
                            )}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(ev) => {
                                const file = ev.target.files?.[0];
                                if (file) void uploadPhoto(e.id, file);
                                ev.target.value = "";
                              }}
                            />
                          </label>
                          <span>
                            {e.shortName ?? e.fullName}
                            {e.middleName ? <span className="block text-[10px] font-normal text-slate-400">{e.middleName}</span> : null}
                            {(e.phone || e.email) ? <span className="block text-[10px] font-normal text-slate-400">{[e.phone, e.email].filter(Boolean).join(" · ")}</span> : null}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-slate-600">{e.position || "—"}</td>
                      <td className="px-3 py-2 text-slate-600">{e.department || "—"}</td>
                      <td className="px-3 py-2">
                        {e.hrRole ? <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">{e.hrRole}</span> : "—"}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {e.userId ? <span className="text-emerald-600" title="Связан с пользователем CRM">●</span> : <span className="text-slate-300" title="Без привязки к пользователю">○</span>}
                          {e.companyRole === "owner" && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-700" title="Владелец компании — полный доступ">владелец</span>}
                          {e.companyRole === "admin" && <span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[9px] font-semibold text-blue-700" title="Есть доступ к разделу «Управление»">админ</span>}
                          {requesterRole === "owner" && e.userId && e.companyRole !== "owner" && (
                            <button
                              type="button"
                              title={e.companyRole === "admin" ? "Убрать доступ к разделу «Управление»" : "Дать доступ к разделу «Управление» (Финансы и Кадры)"}
                              onClick={() => void toggleAdmin(e)}
                              className="cursor-pointer rounded border border-slate-200 px-1 py-0.5 text-[9px] text-slate-500 hover:bg-slate-100"
                            >
                              {e.companyRole === "admin" ? "− управление" : "+ управление"}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button type="button" onClick={() => setEmpForm({ id: e.id, lastName: e.lastName ?? "", firstName: e.firstName ?? "", middleName: e.middleName ?? "", position: e.position, department: e.department ?? "", hrRole: e.hrRole ?? "", phone: e.phone ?? "", email: e.email ?? "", note: e.note })} className="mr-2 cursor-pointer text-blue-600 hover:underline">Изм.</button>
                        <button type="button" onClick={() => void removeItem("employee", e.id)} className="cursor-pointer text-rose-600 hover:underline">Удал.</button>
                      </td>
                    </tr>
                  ))}
                  {employees.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Сотрудников пока нет</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          </div>
        ) : (
          <WorktimeTab />
        )}
      </div>
    </AppShell>
  );
}

const WEEKDAYS_RU = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

function WorktimeTab() {
  const [weekStart, setWeekStart] = useState<Date>(() => startOfWeek(new Date()));
  const [data, setData] = useState<WorklogEmployee[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const days = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, [weekStart]);

  const from = isoDay(days[0]);
  const to = isoDay(days[6]);

  useEffect(() => {
    let cancelled = false;
    setLoadingData(true);
    void fetch(`/api/management/hr/worklog?from=${from}&to=${to}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const json = await res.json();
        if (!cancelled) setData(json.employees ?? []);
      })
      .finally(() => { if (!cancelled) setLoadingData(false); });
    return () => { cancelled = true; };
  }, [from, to]);

  const grid = useMemo(() => {
    return data.map((emp) => {
      const byDay = new Map<string, { signin: number; comment: number; task: number; first: string; last: string }>();
      for (const ev of emp.events) {
        const dayKey = ev.at.slice(0, 10);
        const slot = byDay.get(dayKey) ?? { signin: 0, comment: 0, task: 0, first: ev.at, last: ev.at };
        slot[ev.action] += 1;
        if (ev.at < slot.first) slot.first = ev.at;
        if (ev.at > slot.last) slot.last = ev.at;
        byDay.set(dayKey, slot);
      }
      return { emp, byDay };
    });
  }, [data]);

  const maxActivity = useMemo(() => {
    let max = 1;
    for (const row of grid) {
      for (const slot of row.byDay.values()) {
        max = Math.max(max, slot.comment + slot.task);
      }
    }
    return max;
  }, [grid]);

  function fmtTime(iso: string): string {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Учёт рабочего времени — активность в CRM</h2>
          <p className="text-xs text-slate-500">Входы в систему, работа с задачами и сообщения по дням недели. Интенсивность цвета — объём активности.</p>
        </div>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="outline" onClick={() => setWeekStart((w) => { const d = new Date(w); d.setDate(d.getDate() - 7); return d; })}>← Неделя</Button>
          <Button size="sm" variant="outline" onClick={() => setWeekStart(startOfWeek(new Date()))}>Текущая</Button>
          <Button size="sm" variant="outline" onClick={() => setWeekStart((w) => { const d = new Date(w); d.setDate(d.getDate() + 7); return d; })}>Неделя →</Button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse text-xs">
          <thead>
            <tr className="border-b text-left text-[11px] text-slate-500">
              <th className="min-w-[180px] px-2 py-2">Сотрудник</th>
              {days.map((d, i) => (
                <th key={isoDay(d)} className="px-1 py-2 text-center">
                  <div>{WEEKDAYS_RU[i]}</div>
                  <div className={cn("font-normal", isoDay(d) === isoDay(new Date()) && "font-bold text-blue-600")}>{d.getDate()}.{String(d.getMonth() + 1).padStart(2, "0")}</div>
                </th>
              ))}
              <th className="px-2 py-2 text-center">Итого активность</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {grid.map(({ emp, byDay }) => {
              let totalActions = 0;
              const cells = days.map((d) => {
                const slot = byDay.get(isoDay(d));
                if (!slot) {
                  return (
                    <td key={isoDay(d)} className="px-1 py-1.5 text-center">
                      <span className="inline-block h-8 w-full rounded bg-slate-50" />
                    </td>
                  );
                }
                const actions = slot.comment + slot.task;
                totalActions += actions;
                const intensity = Math.min(1, actions / maxActivity);
                return (
                  <td key={isoDay(d)} className="px-1 py-1.5 text-center">
                    <div
                      title={`${fmtTime(slot.first)}–${fmtTime(slot.last)} · задачи: ${slot.task}, сообщения: ${slot.comment}, входы: ${slot.signin}`}
                      className="flex h-8 w-full cursor-default flex-col items-center justify-center rounded text-[9px] font-semibold leading-tight text-white"
                      style={{ backgroundColor: `rgba(37, 99, 235, ${0.25 + intensity * 0.75})` }}
                    >
                      <span>{fmtTime(slot.first)}–{fmtTime(slot.last)}</span>
                      <span className="opacity-80">{actions > 0 ? `${actions} действ.` : "вход"}</span>
                    </div>
                  </td>
                );
              });
              return (
                <tr key={emp.id}>
                  <td className="px-2 py-1.5">
                    <span className="font-medium text-slate-900">{emp.fullName}</span>
                    <span className="block text-[10px] text-slate-400">
                      {[emp.position, emp.department, emp.hrRole].filter(Boolean).join(" · ") || "—"}
                    </span>
                  </td>
                  {cells}
                  <td className="px-2 py-1.5 text-center font-semibold text-slate-700">{totalActions}</td>
                </tr>
              );
            })}
            {grid.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                  {loadingData ? "Загрузка активности..." : "Нет привязанных к CRM сотрудников — свяжите карточки на вкладке «Сотрудники»"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center gap-4 text-[10px] text-slate-500">
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded" style={{ backgroundColor: "rgba(37,99,235,0.3)" }} /> мало активности</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded" style={{ backgroundColor: "rgba(37,99,235,1)" }} /> высокая активность</span>
        <span>Наведите курсор на ячейку — видны первое/последнее действие и разбивка по типам.</span>
      </div>
      <WorklogChart />
    </div>
  );
}

const CHART_COLORS = ["#2563eb", "#10b981", "#f59e0b", "#e11d48", "#8b5cf6", "#0891b2", "#ea580c", "#4f46e5", "#65a30d", "#db2777", "#0d9488", "#9333ea"];

type ChartPeriod = "day" | "month" | "year";

function WorklogChart() {
  const [period, setPeriod] = useState<ChartPeriod>("day");
  const [data, setData] = useState<WorklogEmployee[]>([]);
  const [loading, setLoading] = useState(false);
  const [truncated, setTruncated] = useState(false);

  const range = useMemo(() => {
    const to = new Date();
    const from = new Date();
    if (period === "day") from.setDate(from.getDate() - 29);
    else if (period === "month") { from.setDate(1); from.setMonth(from.getMonth() - 11); }
    else { from.setFullYear(from.getFullYear() - 2, 0, 1); }
    return { from: isoDay(from), to: isoDay(to) };
  }, [period]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetch(`/api/management/hr/worklog?from=${range.from}&to=${range.to}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const json = await res.json();
        if (!cancelled) {
          setData(json.employees ?? []);
          setTruncated(Boolean(json.truncated));
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [range]);

  // per-employee per-day activity hours: first-to-last event span (min 0.25h when active), capped at 12h/day
  const prepared = useMemo(() => {
    return data.map((emp, empIndex) => {
      const byDay = new Map<string, { first: string; last: string; actions: number; weighted: number }>();
      for (const ev of emp.events) {
        const dayKey = ev.at.slice(0, 10);
        const slot = byDay.get(dayKey) ?? { first: ev.at, last: ev.at, actions: 0, weighted: 0 };
        slot.actions += 1;
        slot.weighted += ev.action === "task" ? 3 : ev.action === "comment" ? 2 : 1;
        if (ev.at < slot.first) slot.first = ev.at;
        if (ev.at > slot.last) slot.last = ev.at;
        byDay.set(dayKey, slot);
      }
      const hoursByDay = new Map<string, { hours: number; actions: number; weighted: number }>();
      for (const [day, slot] of byDay) {
        const spanH = (new Date(slot.last).getTime() - new Date(slot.first).getTime()) / 3_600_000;
        hoursByDay.set(day, { hours: Math.min(12, Math.max(0.25, spanH)), actions: slot.actions, weighted: slot.weighted });
      }
      return { emp, hoursByDay, color: CHART_COLORS[empIndex % CHART_COLORS.length] };
    });
  }, [data]);

  const buckets = useMemo(() => {
    const keys: string[] = [];
    const cursor = new Date(`${range.from}T00:00:00Z`);
    const end = new Date(`${range.to}T00:00:00Z`);
    while (cursor <= end) {
      if (period === "day") keys.push(isoDay(cursor));
      else if (period === "month") keys.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`);
      else keys.push(String(cursor.getFullYear()));
      if (period === "day") cursor.setUTCDate(cursor.getUTCDate() + 1);
      else if (period === "month") cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      else cursor.setUTCFullYear(cursor.getUTCFullYear() + 1);
    }
    return keys;
  }, [range, period]);

  const bucketOfDay = (day: string): string => period === "day" ? day : period === "month" ? day.slice(0, 7) : day.slice(0, 4);

  const series = useMemo(() => {
    return prepared.map(({ emp, hoursByDay, color }) => {
      const points = buckets.map((bucket) => {
        let hours = 0;
        let actions = 0;
        let weighted = 0;
        for (const [day, slot] of hoursByDay) {
          if (bucketOfDay(day) === bucket) {
            hours += slot.hours;
            actions += slot.actions;
            weighted += slot.weighted;
          }
        }
        return { bucket, hours, actions, weighted };
      });
      const totalHours = points.reduce((sum, pt) => sum + pt.hours, 0);
      const activeDays = new Set([...hoursByDay.keys()]).size;
      const totalWeighted = points.reduce((sum, pt) => sum + pt.weighted, 0);
      // integral index: weighted actions per active day — density of meaningful work, independent of calendar length
      const index = activeDays ? totalWeighted / activeDays : 0;
      return { emp, points, color, totalHours, index, activeDays };
    }).filter((row) => row.totalHours > 0 || data.length <= 3);
  }, [prepared, buckets, data.length]);

  const maxHours = Math.max(1, ...series.flatMap((row) => row.points.map((pt) => pt.hours)));
  const H = 180;
  const SLOTW = 46;

  const labelOf = (bucket: string): string => {
    if (period === "day") return `${bucket.slice(8, 10)}.${bucket.slice(5, 7)}`;
    if (period === "month") return `${bucket.slice(5, 7)}.${bucket.slice(0, 4)}`;
    return bucket;
  };

  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-sm font-semibold text-slate-900">Диаграмма активности сотрудников</h3>
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-white" role="group" aria-label="Период группировки">
          {([["day", "Дни"], ["month", "Месяцы"], ["year", "Годы"]] as [ChartPeriod, string][]).map(([id, label], i) => (
            <button
              key={id}
              type="button"
              onClick={() => setPeriod(id)}
              className={cn("cursor-pointer px-3 py-1 text-xs font-medium transition", i > 0 && "border-l border-slate-200", period === id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {truncated && <p className="mb-2 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-700">Данные за период очень объёмные — часть событий не вместилась в выгрузку, часы могут быть занижены. Сократите период для точной картины.</p>}
      <p className="mb-3 text-[11px] text-slate-500">
        Активные часы — время от первого до последнего действия в CRM за день (не более 12 ч/день).
        Индекс в легенде — средневзвешенное число действий в активный день (задача ×3, сообщение ×2, вход ×1): чем выше, тем плотнее работа.
      </p>
      {loading ? <p className="py-8 text-center text-xs text-slate-400">Загрузка диаграммы...</p> : series.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-400">Нет данных активности за выбранный период</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5">
            {series.map((row) => (
              <span key={row.emp.id} className="flex items-center gap-1.5 text-[11px] text-slate-600" title={`Активных дней: ${row.activeDays}. Индекс ${row.index.toFixed(1)} — средневзвешенное число действий в активный день (задача ×3, сообщение ×2, вход ×1)`}>
                <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: row.color }} />
                {row.emp.fullName}
                <span className="font-semibold text-slate-800">{row.totalHours.toFixed(1)} ч</span>
                <span className="rounded bg-slate-100 px-1 text-[10px] text-slate-500">индекс {row.index.toFixed(1)}</span>
              </span>
            ))}
          </div>
          <div className="overflow-x-auto pb-2">
            <svg width={Math.max(360, buckets.length * SLOTW + 40)} height={H + 40} className="block">
              <line x1="24" y1={H} x2={buckets.length * SLOTW + 30} y2={H} stroke="#e2e8f0" strokeWidth="1" />
              {series.map((row) => (
                <g key={row.emp.id}>
                  <polyline
                    fill="none"
                    stroke={row.color}
                    strokeWidth="2"
                    points={row.points.map((pt, i) => `${30 + i * SLOTW + SLOTW / 2},${H - (pt.hours / maxHours) * (H - 16) - 4}`).join(" ")}
                  />
                  {row.points.map((pt, i) => (
                    <circle key={pt.bucket} cx={30 + i * SLOTW + SLOTW / 2} cy={H - (pt.hours / maxHours) * (H - 16) - 4} r="3" fill={row.color}>
                      <title>{`${row.emp.fullName} · ${labelOf(pt.bucket)}: ${pt.hours.toFixed(1)} ч · ${pt.actions} действий`}</title>
                    </circle>
                  ))}
                </g>
              ))}
              {buckets.map((bucket, i) => (
                <text key={bucket} x={30 + i * SLOTW + SLOTW / 2} y={H + 16} textAnchor="middle" fontSize="9" fill="#64748b">{labelOf(bucket)}</text>
              ))}
            </svg>
          </div>
        </>
      )}
    </div>
  );
}
