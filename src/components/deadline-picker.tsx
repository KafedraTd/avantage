"use client";

import { CalendarDays, ChevronLeft, ChevronRight, PinOff } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCalendarDate, formatDeadline, parseDateInput, type Deadline } from "@/lib/deadlines";
import { cn } from "@/lib/utils";

const monthFormatter = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric", timeZone: "UTC" });
const weekdayLabels = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export function todayDate() {
  return new Date().toLocaleDateString("sv-SE");
}

function monthOf(date: string) {
  return `${date.slice(0, 7)}-01`;
}

export function DateCalendar({ month, onMonthChange, selected, onSelect }: {
  month: string;
  onMonthChange: (month: string) => void;
  selected: Deadline;
  onSelect: (date: string) => void;
}) {
  const current = new Date(`${month}T00:00:00Z`);
  const offset = (current.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(current.getTime());
  daysInMonth.setUTCMonth(daysInMonth.getUTCMonth() + 1, 0);
  const total = Math.ceil((offset + daysInMonth.getUTCDate()) / 7) * 7;
  const today = todayDate();

  function navigate(step: number) {
    const next = new Date(current.getTime());
    next.setUTCMonth(next.getUTCMonth() + step);
    onMonthChange(next.toISOString().slice(0, 10));
  }

  return (
    <div className="min-w-0 text-sm">
      <div className="mb-1 flex items-center justify-between gap-1">
        <button type="button" aria-label="Предыдущий месяц" disabled={month === "0001-01-01"} className="grid size-7 place-items-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-40" onClick={() => navigate(-1)}><ChevronLeft aria-hidden className="size-4" /></button>
        <span className="text-center text-xs font-semibold capitalize" aria-live="polite">{monthFormatter.format(current)}</span>
        <button type="button" aria-label="Следующий месяц" disabled={month === "9999-12-01"} className="grid size-7 place-items-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-40" onClick={() => navigate(1)}><ChevronRight aria-hidden className="size-4" /></button>
      </div>
      <div className="grid grid-cols-7 text-center">
        {weekdayLabels.map((day) => <span key={day} className="mb-1 text-[10px] font-medium text-slate-500">{day}</span>)}
        {Array.from({ length: total }, (_, index) => {
          const date = new Date(current.getTime());
          date.setUTCDate(index - offset + 1);
          const iso = date.toISOString().slice(0, 10);
          const outside = !iso.startsWith(month.slice(0, 7));
          const active = iso === selected.start || iso === selected.end;
          const inside = selected.start && selected.end && iso > selected.start && iso < selected.end;
          if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) return <span key={index} />;
          return (
            <button key={iso} type="button" aria-label={formatCalendarDate(iso)} aria-pressed={active} aria-current={iso === today ? "date" : undefined}
              className={cn("h-7 rounded text-center text-xs hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-blue-600", outside && "text-slate-400", iso === today && !active && "font-bold text-blue-700", inside && "rounded-none bg-blue-50", active && "bg-blue-600 font-semibold text-white hover:bg-blue-700")}
              onClick={() => { if (outside) onMonthChange(monthOf(iso)); onSelect(iso); }}
            >{date.getUTCDate()}</button>
          );
        })}
      </div>
    </div>
  );
}

function DateField({ label, text, onText, selected, autoFocus = false }: {
  label: string;
  text: string;
  onText: (text: string) => void;
  selected: Deadline;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [month, setMonth] = useState(() => monthOf(parseDateInput(text) ?? selected.end ?? todayDate()));

  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={id} className="flex items-center gap-2 text-xs font-medium text-slate-600">
        <span className="shrink-0">{label}</span>
        <Input id={id} className="h-8 min-w-0" autoFocus={autoFocus} placeholder="ДД.ММ.ГГГГ" maxLength={10} value={text} onChange={(event) => {
          const value = event.target.value;
          onText(value);
          const date = parseDateInput(value);
          if (date) setMonth(monthOf(date));
        }} />
      </label>
      <DateCalendar month={month} onMonthChange={setMonth} selected={selected} onSelect={(date) => onText(formatCalendarDate(date))} />
    </div>
  );
}

export function DeadlinePanel({ deadline, onSave, onClose }: {
  deadline: Deadline;
  onSave: (deadline: Deadline) => Promise<void>;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(!deadline.end);
  const [useStart, setUseStart] = useState(Boolean(deadline.start));
  const [startText, setStartText] = useState(deadline.start ? formatCalendarDate(deadline.start) : "");
  const [endText, setEndText] = useState(deadline.end ? formatCalendarDate(deadline.end) : "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const start = useStart ? parseDateInput(startText) : null;
  const end = parseDateInput(endText);

  async function save(next: Deadline) {
    setPending(true);
    setError("");
    try {
      await onSave(next);
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить дедлайн");
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!end || (useStart && !start)) {
      setError("Введите даты в формате ДД.ММ.ГГГГ.");
      return;
    }
    if (start && start > end) {
      setError("Дата начала должна быть не позже даты окончания.");
      return;
    }
    void save({ start, end });
  }

  return (
    <div className={cn("w-[280px] max-w-full", editing && useStart && "w-[460px]")}>
      <div className="flex items-center justify-between gap-2 px-3 pt-1 pb-2 font-semibold">
        <span>Стикер «Дедлайн»</span>
        {deadline.end && <button type="button" disabled={pending} aria-label="Открепить дедлайн" title="Открепить дедлайн" className="rounded p-0.5 text-slate-500 hover:text-red-600" onClick={() => void save({ start: null, end: null })}><PinOff aria-hidden className="size-4" /></button>}
      </div>
      {editing ? (
        <form className="space-y-3 px-3 pb-1" onSubmit={submit}>
          <fieldset disabled={pending} className="space-y-3">
            <div className={cn("grid gap-3", useStart && "min-[500px]:grid-cols-2")}>
              {useStart && <DateField key="start" label="С" text={startText} onText={setStartText} selected={{ start, end }} />}
              <DateField key="end" label={useStart ? "До" : "Дата"} text={endText} onText={setEndText} selected={{ start, end }} autoFocus />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="accent-blue-600" checked={useStart} onChange={(event) => setUseStart(event.target.checked)} /> Добавить дату начала
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={onClose}>Отмена</Button>
              <Button size="sm">Сохранить</Button>
            </div>
          </fieldset>
        </form>
      ) : (
        <div className="flex items-center gap-2 px-3 py-2">
          <CalendarDays aria-hidden className="size-4 text-slate-500" />
          <span>{formatDeadline(deadline)}</span>
          <button type="button" disabled={pending} className="ml-auto text-blue-700 hover:underline" onClick={() => setEditing(true)}>Изменить</button>
        </div>
      )}
      {error && <p role="alert" className="px-3 py-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}
