"use client";

import * as Popover from "@radix-ui/react-popover";
import { ListTree, Plus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatColumnDuration } from "@/components/task-sticker-controls";

async function apiJson<T = Record<string, unknown>>(response: Response, fallback: string): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as { error?: string }).error ?? fallback);
  return data as T;
}

export type MilestoneMark = {
  id: string;
  listKind: string;
  listName: string;
  dtNumber?: string;
  title: string;
  cost: number;
  markDate?: string | null;
  createdBy: string;
  createdAt: string;
};

type TimelineMove = {
  id: string;
  columnId: string;
  columnTitle: string;
  enteredAt: string;
  marks: MilestoneMark[];
};

type TimelineData = {
  moves: TimelineMove[];
  columns: { id: string; title: string; color: string; position: number }[];
  archivedAt: string | null;
  currentColumnId: string;
  dtNumbers?: string[];
};

type CustomList = { id: string; name: string; items: string[] };
type FinanceServiceItem = { id: string; name: string; price: number };

function formatDateTime(iso: string): { date: string; time: string } | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return { date: `${dd}.${mm}.${yyyy}`, time: `${hh}:${min}` };
}

export function formatCostRubles(kopecks: number) {
  return `${(kopecks / 100).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽`;
}

function formatCostInput(kopecks: number): string {
  if (!kopecks) return "";
  return (kopecks / 100).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function parseCostInput(raw: string): number {
  const normalized = raw.replace(/[\s ]/g, "").replace(",", ".");
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 100);
}

function normalizeCostTyping(raw: string): string {
  // keep digits, single comma/dot, auto-insert thin thousand separators in the integer part
  const cleaned = raw.replace(/[^\d.,]/g, "").replace(/\./g, ",");
  const firstComma = cleaned.indexOf(",");
  const intPart = (firstComma === -1 ? cleaned : cleaned.slice(0, firstComma)).replace(/[\s ]/g, "").slice(0, 12);
  const decPart = firstComma === -1 ? "" : cleaned.slice(firstComma + 1).replace(/[^\d]/g, "").slice(0, 2);
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return firstComma === -1 ? grouped : `${grouped},${decPart}`;
}

function skipAnnotation(moves: TimelineMove[], index: number, positions: Map<string, number>): string | null {
  if (index === 0) return null;
  const from = positions.get(moves[index - 1].columnId);
  const to = positions.get(moves[index].columnId);
  if (from === undefined || to === undefined) return null;
  const diff = to - from;
  if (diff >= 2) return `минуя ${diff - 1} ${plural(diff - 1, "колонку", "колонки", "колонок")} вперёд →`;
  if (diff === -1) return "← шаг назад";
  if (diff <= -2) return `← назад минуя ${-diff - 1} ${plural(-diff - 1, "колонку", "колонки", "колонок")}`;
  return null;
}

function plural(n: number, one: string, few: string, many: string) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}


function shortDt(dt: string): string {
  const parts = dt.split("/");
  return parts.length === 3 ? parts[2] : dt;
}

function groupedMarks(marks: MilestoneMark[]): { key: string; label: string; title: string; marks: MilestoneMark[] }[] {
  const groups = new Map<string, MilestoneMark[]>();
  for (const mark of marks) {
    const key = mark.dtNumber?.trim() || "";
    const list = groups.get(key) ?? [];
    list.push(mark);
    groups.set(key, list);
  }
  const result: { key: string; label: string; title: string; marks: MilestoneMark[] }[] = [];
  const shared = groups.get("");
  if (shared) result.push({ key: "", label: "Вся задача", title: "Метки всей задачи — расход делится поровну между ДТ", marks: shared });
  for (const [dt, list] of groups) {
    if (!dt) continue;
    result.push({ key: dt, label: `ДТ ${shortDt(dt)}`, title: `Метки декларации ${dt}`, marks: list });
  }
  return result;
}

function MarkChip({ mark, editable, onDelete }: { mark: MilestoneMark; editable: boolean; onDelete?: (markId: string) => void }) {
  const stamp = formatDateTime(mark.createdAt);
  const stampText = `${stamp ? `\nНазначена ${stamp.date} ${stamp.time}` : ""}${mark.dtNumber ? `\nДТ: ${mark.dtNumber}` : ""}`;
  return (
    <span className="group/mark inline-flex max-w-full items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 shadow-sm" title={`${mark.listName ? `${mark.listName}: ` : ""}${mark.title}${stampText}`}>
      <span className="truncate">{mark.title}</span>
      {mark.cost > 0 && <span className="shrink-0 font-medium text-slate-900">{formatCostRubles(mark.cost)}</span>}
      {mark.markDate && <span className="shrink-0 text-slate-400">{mark.markDate.slice(8, 10)}.{mark.markDate.slice(5, 7)}.{mark.markDate.slice(0, 4)}</span>}
      {editable && onDelete && <button type="button" aria-label={`Удалить метку ${mark.title}`} onClick={(event) => { event.stopPropagation(); onDelete(mark.id); }} className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="size-3" /></button>}
    </span>
  );
}

function MarkForm({ moveId, customLists, services, dtNumbers, pending, onSubmit, onCancel }: {
  moveId: string;
  customLists: CustomList[];
  services: FinanceServiceItem[];
  dtNumbers: string[];
  pending: boolean;
  onSubmit: (moveId: string, value: { listKind: string; listName: string; title: string; cost: number; dtNumber: string; markDate?: string | null }) => void;
  onCancel: () => void;
}) {
  const [listKey, setListKey] = useState("");
  const [item, setItem] = useState("");
  const [title, setTitle] = useState("");
  const [costRaw, setCostRaw] = useState("");
  const [dtNumber, setDtNumber] = useState(dtNumbers.length === 1 ? dtNumbers[0] : "");
  const [markDate, setMarkDate] = useState("");
  const costTouched = useRef(false);

  const listOptions = [
    ...customLists.map((list) => ({ key: `custom:${list.id}`, label: list.name, kind: "custom" as const, items: list.items.map((name) => ({ name, price: null as number | null })) })),
    { key: "services", label: "Услуги", kind: "services" as const, items: services.map((service) => ({ name: service.name, price: service.price })) },
  ];
  const selected = listOptions.find((option) => option.key === listKey);
  const itemOptions = selected?.items ?? [];

  function pickItem(value: string) {
    setItem(value);
    setTitle(value);
    const found = itemOptions.find((option) => option.name === value);
    if (!costTouched.current && found?.price != null && found.price > 0) {
      setCostRaw(formatCostInput(Math.round(found.price * 100)));
    }
  }

  return (
    <form
      className="mt-1 space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/60 p-2"
      onClick={(event) => event.stopPropagation()}
      onSubmit={(event) => {
        event.preventDefault();
        if (!selected || !title.trim() || pending) return;
        onSubmit(moveId, { listKind: selected.kind, listName: selected.label, title: title.trim(), cost: parseCostInput(costRaw), dtNumber: dtNumbers.length === 1 ? dtNumbers[0] : dtNumber, markDate: markDate || null });
      }}
    >
      <div className="flex gap-1.5">
        <Select value={listKey} onValueChange={(value) => { setListKey(value); setItem(""); setTitle(""); costTouched.current = false; setCostRaw(""); }}>
          <SelectTrigger aria-label="Выбор перечня" className="h-7 flex-1 text-xs"><SelectValue placeholder="Перечень" /></SelectTrigger>
          <SelectContent>
            {listOptions.map((option) => <SelectItem key={option.key} value={option.key} className="text-xs">{option.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={item} onValueChange={pickItem} disabled={!selected || itemOptions.length === 0}>
          <SelectTrigger aria-label="Выбор элемента" className="h-7 flex-1 text-xs"><SelectValue placeholder={selected && !itemOptions.length ? "Перечень пуст" : "Элемент"} /></SelectTrigger>
          <SelectContent>
            {itemOptions.map((option) => <SelectItem key={option.name} value={option.name} className="text-xs">{option.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {dtNumbers.length > 1 && (
        <Select value={dtNumber || "__shared__"} onValueChange={(value) => setDtNumber(value === "__shared__" ? "" : value)}>
          <SelectTrigger aria-label="Привязка к номеру ДТ" className="h-7 text-xs"><SelectValue placeholder="Номер ДТ" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__shared__" className="text-xs">Вся задача — разделить поровну</SelectItem>
            {dtNumbers.map((dt) => <SelectItem key={dt} value={dt} className="text-xs">ДТ {dt}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Название метки" maxLength={255} aria-label="Название метки" className="h-7 text-xs" />
      <div className="flex items-center gap-1.5">
        <Input
          value={costRaw}
          onChange={(event) => { costTouched.current = true; setCostRaw(normalizeCostTyping(event.target.value)); }}
          placeholder="Стоимость, ₽"
          aria-label="Стоимость в рублях"
          inputMode="decimal"
          className="h-7 w-32 text-xs"
        />
        <Input
          type="date"
          value={markDate}
          onChange={(event) => setMarkDate(event.target.value)}
          aria-label="Дата метки"
          title="Дата метки"
          className="h-7 w-32 text-xs"
        />
        <div className="ml-auto flex gap-1">
          <Button type="submit" size="sm" disabled={pending || !selected || !title.trim()} className="h-7 px-2 text-xs">Добавить</Button>
          <Button type="button" size="sm" variant="outline" onClick={onCancel} className="h-7 px-2 text-xs">Отмена</Button>
        </div>
      </div>
    </form>
  );
}

function TimelineView({ data, editable, customLists, services, onAddMark, onDeleteMark, actionPending }: {
  data: TimelineData;
  editable: boolean;
  customLists: CustomList[];
  services: FinanceServiceItem[];
  onAddMark?: (moveId: string, value: { listKind: string; listName: string; title: string; cost: number; dtNumber: string; markDate?: string | null }) => Promise<boolean>;
  onDeleteMark?: (markId: string) => void;
  actionPending: boolean;
}) {
  const [formMoveId, setFormMoveId] = useState<string | null>(null);
  const columnsById = new Map(data.columns.map((column) => [column.id, column]));
  const positions = new Map(data.columns.map((column, index) => [column.id, index]));
  const [now] = useState(() => Date.now());
  const end = data.archivedAt ? new Date(data.archivedAt).getTime() : now;

  if (!data.moves.length) return <p className="p-3 text-xs text-slate-500">История перемещений пока пуста.</p>;

  return (
    <ol className="relative space-y-0 py-1 pl-1">
      {data.moves.map((move, index) => {
        const column = columnsById.get(move.columnId);
        const color = column?.color ?? "#94a3b8";
        const title = column?.title ?? (move.columnTitle ? `${move.columnTitle}` : "Колонка удалена");
        const stamp = formatDateTime(move.enteredAt);
        const enteredMs = new Date(move.enteredAt).getTime();
        const nextMs = index + 1 < data.moves.length ? new Date(data.moves[index + 1].enteredAt).getTime() : end;
        const duration = Math.max(0, nextMs - enteredMs);
        const skip = skipAnnotation(data.moves, index, positions);
        const isLast = index === data.moves.length - 1;
        const isCurrent = isLast && move.columnId === data.currentColumnId;
        return (
          <li key={move.id} className="relative pb-4 pl-5 last:pb-1">
            {!isLast && <span aria-hidden className="absolute left-[5px] top-4 bottom-0 w-px bg-slate-200" />}
            <span aria-hidden className="absolute left-0 top-1 size-[11px] rounded-full border-2 border-white shadow" style={{ backgroundColor: color }} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-xs font-medium text-slate-800">{stamp?.date ?? ""} <span className="text-slate-500">{stamp?.time ?? ""}</span></span>
                {index === 0 && <span className="text-[10px] text-slate-400">создание</span>}
              </div>
              <p className="text-[11px] font-medium leading-4" style={{ color }}>{title}{isCurrent ? " — сейчас здесь" : ""}</p>
              {skip && <p className="text-[10px] italic text-slate-400">{skip}</p>}
              <p className="text-[10px] text-slate-500">
                {isLast ? `в колонке ${formatColumnDuration(duration)}${data.archivedAt ? " (архив)" : ""}` : `пробыла ${formatColumnDuration(duration)}`}
              </p>
              {(move.marks.length > 0 || editable) && (
                <div className="mt-1">
                  {(() => {
                    const groups = groupedMarks(move.marks);
                    const needTree = groups.length > 1 || (groups.length === 1 && groups[0].key !== "");
                    if (!needTree) {
                      return <div className="flex flex-wrap items-center gap-1">
                        {move.marks.map((mark) => <MarkChip key={mark.id} mark={mark} editable={editable} onDelete={onDeleteMark} />)}
                      </div>;
                    }
                    return <div className="space-y-1.5">
                      {groups.map((group) => (
                        <div key={group.key || "shared"} className="relative border-l-2 border-slate-300 pl-2">
                          <span aria-hidden className="absolute -left-px top-0 h-full w-0.5 rounded bg-slate-300" />
                          <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400" title={group.title}>{group.label}</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            {group.marks.map((mark) => <MarkChip key={mark.id} mark={mark} editable={editable} onDelete={onDeleteMark} />)}
                          </div>
                        </div>
                      ))}
                    </div>;
                  })()}
                  {editable && formMoveId !== move.id && (
                    <button type="button" aria-label="Добавить метку" title="Добавить метку к этапу" onClick={(event) => { event.stopPropagation(); setFormMoveId(move.id); }} className="mt-1 cursor-pointer inline-flex h-5 items-center gap-0.5 rounded-md border border-dashed border-slate-300 px-1 text-[10px] text-slate-500 hover:border-blue-400 hover:text-blue-600">
                      <Plus className="size-3" /> метка
                    </button>
                  )}
                </div>
              )}
              {editable && formMoveId === move.id && onAddMark && (
                <MarkForm
                  moveId={move.id}
                  customLists={customLists}
                  services={services}
                  dtNumbers={data.dtNumbers ?? []}
                  pending={actionPending}
                  onCancel={() => setFormMoveId(null)}
                  onSubmit={(targetMoveId, value) => { void onAddMark(targetMoveId, value).then((ok) => { if (ok) setFormMoveId(null); }); }}
                />
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}


export function TaskTimelinePanel({ taskId, projectId, customLists, refreshTick = 0 }: { taskId: string; projectId: string; customLists: CustomList[]; refreshTick?: number }) {
  const [data, setData] = useState<TimelineData | null>(null);
  const [services, setServices] = useState<FinanceServiceItem[]>([]);
  const [error, setError] = useState("");
  const [actionPending, setActionPending] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/tasks/${taskId}/timeline`);
      const next = await apiJson<TimelineData>(response, "Не удалось загрузить историю");
      setData(next);
      setError("");
    } catch {
      setError("Не удалось загрузить историю");
    }
  }, [taskId]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  useEffect(() => {
    fetch(`/api/projects/${projectId}/services`).then(async (response) => {
      if (!response.ok) return;
      const next = await response.json() as { services?: FinanceServiceItem[] };
      setServices(next.services ?? []);
    }).catch(() => null);
  }, [load, projectId]);

  async function addMark(moveId: string, value: { listKind: string; listName: string; title: string; cost: number; dtNumber: string; markDate?: string | null }): Promise<boolean> {
    setActionPending(true);
    try {
      const response = await fetch(`/api/tasks/${taskId}/marks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moveId, ...value }),
      });
      await apiJson(response, "Не удалось добавить метку");
      await load();
      return true;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось добавить метку");
      return false;
    } finally {
      setActionPending(false);
    }
  }

  async function deleteMark(markId: string) {
    setActionPending(true);
    try {
      await fetch(`/api/tasks/${taskId}/marks`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markId }),
      });
      await load();
    } finally {
      setActionPending(false);
    }
  }

  if (!data) return <p className="py-6 text-center text-xs text-slate-400">{error || "Загружаем этапы..."}</p>;

  const allMarks = data.moves.flatMap((move) => move.marks).filter((mark) => mark.cost > 0);
  const totalKopecks = allMarks.reduce((sum, mark) => sum + mark.cost, 0);
  const sharedKopecks = allMarks.filter((mark) => !mark.dtNumber?.trim()).reduce((sum, mark) => sum + mark.cost, 0);
  const perDt = new Map<string, number>();
  for (const mark of allMarks) {
    const dt = mark.dtNumber?.trim();
    if (!dt) continue;
    perDt.set(dt, (perDt.get(dt) ?? 0) + mark.cost);
  }

  return (
    <div>
      {totalKopecks > 0 && (
        <div className="mb-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm">
          <p className="font-semibold text-slate-800">Расходы по меткам: {formatCostRubles(totalKopecks)}</p>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
            {sharedKopecks > 0 && <span title="Делится поровну между всеми ДТ задачи">Вся задача: <b className="text-slate-700">{formatCostRubles(sharedKopecks)}</b></span>}
            {[...perDt.entries()].map(([dt, sum]) => <span key={dt} title={dt}>ДТ {dt.split("/")[2] ?? dt}: <b className="text-slate-700">{formatCostRubles(sum)}</b></span>)}
          </div>
        </div>
      )}
      {error && <p role="alert" className="mb-2 text-xs text-red-700">{error}</p>}
      <TimelineView data={data} editable customLists={customLists} services={services} onAddMark={addMark} onDeleteMark={deleteMark} actionPending={actionPending} />
    </div>
  );
}

export function TaskTimelineButton({ taskId, projectId, customLists }: { taskId: string; projectId: string; customLists: CustomList[] }) {
  const [hoverOpen, setHoverOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [data, setData] = useState<TimelineData | null>(null);
  const [services, setServices] = useState<FinanceServiceItem[]>([]);
  const [error, setError] = useState("");
  const [actionPending, setActionPending] = useState(false);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/tasks/${taskId}/timeline`);
      const next = await apiJson<TimelineData>(response, "Не удалось загрузить историю");
      setData(next);
      setError("");
    } catch {
      setError("Не удалось загрузить историю");
    }
  }, [taskId]);

  const loadServices = useCallback(async () => {
    try {
      const response = await fetch(`/api/projects/${projectId}/services`);
      const next = await apiJson<{ services: FinanceServiceItem[] }>(response, "");
      setServices(next.services);
    } catch {
      setServices([]);
    }
  }, [projectId]);

  useEffect(() => () => {
    if (openTimer.current) clearTimeout(openTimer.current);
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  function scheduleOpen() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    if (openTimer.current) clearTimeout(openTimer.current);
    openTimer.current = setTimeout(() => { setHoverOpen(true); void load(); }, 350);
  }
  function scheduleClose() {
    if (openTimer.current) clearTimeout(openTimer.current);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setHoverOpen(false), 250);
  }
  function cancelClose() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }

  function openDialog() {
    if (openTimer.current) clearTimeout(openTimer.current);
    setHoverOpen(false);
    setDialogOpen(true);
    void load();
    void loadServices();
  }

  async function addMark(moveId: string, value: { listKind: string; listName: string; title: string; cost: number; dtNumber: string; markDate?: string | null }): Promise<boolean> {
    setActionPending(true);
    try {
      const response = await fetch(`/api/tasks/${taskId}/marks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moveId, ...value }),
      });
      await apiJson(response, "Не удалось добавить метку");
      await load();
      return true;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось добавить метку");
      return false;
    } finally {
      setActionPending(false);
    }
  }

  async function deleteMark(markId: string) {
    setActionPending(true);
    try {
      await fetch(`/api/tasks/${taskId}/marks`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markId }),
      });
      await load();
    } finally {
      setActionPending(false);
    }
  }

  return (
    <>
      <Popover.Root open={hoverOpen && !dialogOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label="История задачи и метки этапов"
            title="Этапы задачи"
            className="mt-1 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-blue-600"
            onMouseEnter={scheduleOpen}
            onMouseLeave={scheduleClose}
            onClick={(event) => { event.stopPropagation(); openDialog(); }}
          >
            <ListTree className="size-3.5" />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side="right"
            align="start"
            sideOffset={8}
            collisionPadding={12}
            onOpenAutoFocus={(event) => event.preventDefault()}
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            className={cn("z-50 max-h-80 w-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl")}
          >
            <p className="px-1 pb-1 text-xs font-semibold text-slate-700">Этапы задачи</p>
            {error && <p className="px-1 text-[11px] text-red-600">{error}</p>}
            {data
              ? <TimelineView data={data} editable={false} customLists={customLists} services={services} actionPending={false} />
              : !error && <p className="px-1 text-[11px] text-slate-400">Загрузка…</p>}
            <p className="px-1 pt-1 text-[10px] text-slate-400">Клик по иконке — добавление меток</p>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="flex max-h-[85dvh] max-w-lg flex-col gap-0 overflow-hidden p-0" onClick={(event) => event.stopPropagation()}>
          <DialogHeader className="shrink-0 border-b border-slate-200 px-5 py-4">
            <DialogTitle className="text-base">Этапы и метки задачи</DialogTitle>
            <DialogDescription className="text-xs">История перехода задачи по колонкам. К любому этапу можно добавить метки из перечней доски или услуг.</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
            {error && <p role="alert" className="mb-2 rounded bg-red-50 p-2 text-xs text-red-700">{error}</p>}
            {data
              ? <TimelineView data={data} editable customLists={customLists} services={services} onAddMark={addMark} onDeleteMark={(markId) => void deleteMark(markId)} actionPending={actionPending} />
              : <p className="text-xs text-slate-400">Загрузка…</p>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
