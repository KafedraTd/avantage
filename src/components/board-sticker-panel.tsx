"use client";

import * as Popover from "@radix-ui/react-popover";
import { ArrowLeft, BarChart3, CalendarDays, ChevronDown, Funnel, Pencil, Plus, Settings, Tag, UserCircle, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { StickerIcon } from "@/components/sticker-icon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { stickerColors, type StickerFilter } from "@/lib/sticker-filters";
import type { Sticker } from "@/lib/types";
import { cn } from "@/lib/utils";

type PanelProps = {
  boardName: string;
  filters: StickerFilter[];
  hidden: string[];
  selection: string[];
  canManage: boolean;
  onSelect: (id: string, options: string[]) => void;
  onClear: () => void;
  onCreate: (value: { groupName: string; name: string; color: string }) => Promise<void>;
  onEdit: (sticker?: Sticker) => void;
  onVisibility: (id: string, visible: boolean) => Promise<void>;
};

function FilterIcon({ id, className = "size-3.5" }: { id: string; className?: string }) {
  const Icon = id === "assignee" ? UserCircle : id === "deadline" ? CalendarDays : id === "priority" ? BarChart3 : Tag;
  return <Icon className={className} aria-hidden />;
}

function OptionLabel({ id, label, color, icon }: { id: string; label: string; color?: string; icon?: string | null }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5", color && "text-slate-800")} style={{ backgroundColor: color }}>
      {icon ? <StickerIcon name={icon} className="size-3.5 shrink-0" /> : <FilterIcon id={id} />}
      <span className="truncate">{label}</span>
    </span>
  );
}

function AddState({ groupName, onCreate }: { groupName: string; onCreate: PanelProps["onCreate"] }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(stickerColors[0][0]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || pending) return;
    setPending(true);
    setError("");
    try {
      await onCreate({ groupName, name: name.trim(), color });
      setAdding(false);
      setName("");
      setColor(stickerColors[0][0]);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось добавить состояние");
    } finally {
      setPending(false);
    }
  }

  if (!adding) return <button type="button" className="inline-flex items-center gap-1 rounded px-2 py-1 text-sm text-blue-600 hover:bg-blue-50" onClick={() => setAdding(true)}><Plus className="size-3.5" /> Добавить состояние</button>;

  return (
    <form className="space-y-2 px-1 pt-1" onSubmit={save}>
      <div className="flex items-center gap-1">
        <Input autoFocus aria-label="Название состояния" placeholder="Введите название…" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required className="h-8 min-w-0 text-xs" />
        <Button size="sm" variant="ghost" className="h-8 px-1.5 text-blue-700" disabled={pending || !name.trim()}>Сохранить</Button>
        <button type="button" aria-label="Отменить добавление" className="rounded p-1 text-slate-500 hover:bg-slate-100" disabled={pending} onClick={() => { setAdding(false); setError(""); setName(""); setColor(stickerColors[0][0]); }}><X className="size-3.5" /></button>
      </div>
      <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-100 px-2 py-1.5">
        {stickerColors.map(([hex, label]) => (
          <button key={hex} type="button" aria-label={label} aria-pressed={color === hex} onClick={() => setColor(hex)} style={{ backgroundColor: hex }} className={cn("size-5 rounded-full", color === hex && "ring-2 ring-blue-500 ring-offset-1")} />
        ))}
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </form>
  );
}

function FilterDropdown({ filter, selected, canManage, onSelect, onConfigure, onCreate }: {
  filter: StickerFilter;
  selected: string[];
  canManage: boolean;
  onSelect: PanelProps["onSelect"];
  onConfigure: (id: string) => void;
  onCreate: PanelProps["onCreate"];
}) {
  const [open, setOpen] = useState(false);
  const active = filter.options.filter((option) => selected.includes(option.id));
  const allSelected = active.length === filter.options.length && active.length > 0;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className={cn("inline-flex h-6 max-w-full items-center gap-1.5 rounded-md border border-slate-200 bg-white px-1.5 text-xs text-slate-600 hover:border-blue-400", (active.length > 0 || open) && "border-blue-400 text-blue-700")}>
        <FilterIcon id={filter.id} />
        <span className="truncate">{filter.name}</span>
        <span className={cn("inline-flex min-w-4 items-center justify-center rounded bg-slate-200 p-0.5 text-slate-600", active.length > 0 && "bg-blue-600 text-white")}>{active.length || <Funnel className="size-3" aria-hidden />}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content aria-label={`Фильтр «${filter.name}»`} sideOffset={6} align="start" collisionPadding={10} className="z-40 max-h-(--radix-popover-content-available-height) w-72 max-w-[calc(100vw-1.25rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 text-slate-900 shadow-lg">
          <div className="flex items-center justify-between gap-2 px-1 pb-2">
            <h3 className="min-w-0 wrap-break-word text-sm font-semibold">Стикер «{filter.name}»</h3>
            {canManage && <button type="button" aria-label={`Настроить «${filter.name}»`} className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={() => { setOpen(false); onConfigure(filter.id); }}><Settings className="size-4" /></button>}
          </div>
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-1 pb-2 text-xs text-slate-500">
            <span>{filter.groupName ? "Состояния" : "Значения"} ({filter.options.length})</span>
            <label className="flex items-center gap-2"><span>Выбрать все</span><input type="checkbox" className="accent-blue-600" checked={allSelected} onChange={() => onSelect(filter.id, allSelected ? [] : filter.options.map((option) => option.id))} /></label>
          </div>
          <div className="max-h-56 overflow-y-auto py-1">
            {filter.options.map((option) => (
              <label key={option.id} className="flex cursor-pointer items-center justify-between gap-2 rounded px-1 py-1 text-xs hover:bg-slate-50">
                <OptionLabel id={filter.id} label={option.label} color={option.color} icon={option.sticker?.icon} />
                <input type="checkbox" className="shrink-0 accent-blue-600" checked={selected.includes(option.id)} onChange={(event) => onSelect(filter.id, event.target.checked ? [...selected, option.id] : selected.filter((id) => id !== option.id))} />
              </label>
            ))}
          </div>
          {canManage && filter.groupName && <AddState groupName={filter.groupName} onCreate={onCreate} />}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function BoardStickerPanel({ boardName, filters, hidden, selection, canManage, onSelect, onClear, onCreate, onEdit, onVisibility }: PanelProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [details, setDetails] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [pendingFilter, setPendingFilter] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState("");
  const shown = filters.filter((filter) => !hidden.includes(filter.id));
  const hasSelection = shown.some((filter) => filter.options.some((option) => selection.includes(option.id)));
  const currentFilter = filters.find((filter) => filter.id === details);

  function configure(id: string | null) {
    setDetails(id);
    setSettingsError("");
    setSettingsOpen(true);
  }

  async function changeVisibility(id: string, visible: boolean) {
    setPendingFilter(id);
    setSettingsError("");
    try {
      await onVisibility(id, visible);
    } catch (problem) {
      setSettingsError(problem instanceof Error ? problem.message : "Не удалось обновить видимость");
    } finally {
      setPendingFilter(null);
    }
  }

  function visibilityControl(filter: StickerFilter) {
    const visible = !hidden.includes(filter.id);
    return (
      <button
        type="button"
        role="switch"
        aria-label={`Показывать фильтр «${filter.name}» на доске`}
        aria-checked={visible}
        disabled={pendingFilter !== null}
        onClick={() => void changeVisibility(filter.id, !visible)}
        className={cn("inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 disabled:opacity-50", visible ? "justify-end bg-blue-500" : "bg-slate-300")}
      ><span className="size-3 rounded-full bg-white" /></button>
    );
  }

  return (
    <Dialog open={settingsOpen} onOpenChange={(open) => { setSettingsOpen(open); if (open) { setDetails(null); setSettingsError(""); } }}>
      <div className="mb-2 flex flex-wrap items-start gap-2" aria-label="Фильтры доски">
        <div className="flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-slate-100/95 p-1 shadow-sm">
          {canManage && <DialogTrigger asChild><button type="button" aria-label="Настройки доски" title="Настройки доски" className="grid size-6 place-items-center rounded-md text-slate-600 hover:bg-white"><Settings className="size-4" /></button></DialogTrigger>}
          {shown.slice(0, expanded ? undefined : 4).map((filter) => (
            <FilterDropdown key={filter.id} filter={filter} selected={filter.options.filter((option) => selection.includes(option.id)).map((option) => option.id)} canManage={canManage} onSelect={onSelect} onConfigure={configure} onCreate={onCreate} />
          ))}
          {shown.length > 4 && <button type="button" aria-expanded={expanded} className="flex h-6 items-center gap-1 rounded-md bg-white px-1.5 text-xs text-slate-600 hover:text-blue-700" onClick={() => setExpanded(!expanded)}><ChevronDown className={cn("size-3.5", expanded && "rotate-180")} /> {expanded ? "Свернуть" : `Ещё ${shown.length - 4}`}</button>}
          {canManage && <button type="button" aria-label="Создать группу стикеров" title="Создать группу стикеров" className="grid size-6 place-items-center rounded-md text-slate-600 hover:bg-white hover:text-blue-700" onClick={() => onEdit()}><Plus className="size-4" /></button>}
        </div>
        {hasSelection && <button type="button" className="flex h-8 items-center gap-1 rounded-lg bg-white/95 px-2 text-xs text-slate-700 hover:text-blue-700" onClick={onClear}><X className="size-3.5" /> Сбросить фильтры</button>}
      </div>

      {canManage && <DialogContent className="flex h-[min(42rem,90dvh)] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-slate-200 px-6 py-5 pr-12">
          <DialogTitle className="wrap-break-word leading-tight">Настройки доски «{boardName}»</DialogTitle>
          <DialogDescription className="sr-only">Настройте фильтры и состояния стикеров этой доски.</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <aside className="shrink-0 border-b border-slate-200 p-3 sm:w-48 sm:border-r sm:border-b-0">
            <button type="button" onClick={() => setDetails(null)} className="flex w-full items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-left text-sm font-medium"><Tag className="size-4 text-slate-500" /> Стикеры</button>
          </aside>
          <section className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
            {settingsError && <p role="alert" className="mb-3 rounded bg-red-50 p-2 text-sm text-red-700">{settingsError}</p>}
            {currentFilter ? (
              <div className="space-y-4">
                <button type="button" className="flex items-center gap-1 text-sm text-blue-600 hover:underline" onClick={() => setDetails(null)}><ArrowLeft className="size-4" /> Назад к списку стикеров доски</button>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Стикер «{currentFilter.name}»</h3>
                  <div className="flex items-center gap-2 text-xs text-slate-500">На панели {visibilityControl(currentFilter)}</div>
                </div>
                <div className="space-y-1 rounded-xl border border-slate-200 p-3">
                  <p className="pb-1 text-sm text-slate-500">{currentFilter.groupName ? "Состояния" : "Значения из полей задачи"}</p>
                  {currentFilter.options.map((option) => (
                    <div key={option.id} className="flex items-center gap-2 text-sm">
                      <OptionLabel id={currentFilter.id} label={option.label} color={option.color} icon={option.sticker?.icon} />
                      {option.sticker && <button type="button" aria-label={`Изменить «${option.label}»`} onClick={() => onEdit(option.sticker)} className="rounded p-1 text-slate-500 hover:bg-slate-100"><Pencil className="size-3.5" /></button>}
                    </div>
                  ))}
                  {currentFilter.groupName && <AddState key={currentFilter.id} groupName={currentFilter.groupName} onCreate={onCreate} />}
                </div>
              </div>
            ) : (
              <>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Стикеры на доске</h3>
                  <button type="button" onClick={() => onEdit()} className="flex items-center gap-1 text-sm text-blue-600 hover:underline"><Plus className="size-4" /> Создать группу</button>
                </div>
                <div className="grid gap-2 md:grid-cols-2">
                  {filters.map((filter) => (
                    <article key={filter.id} className="min-w-0 rounded-xl border border-slate-200 p-3 shadow-xs">
                      <div className="mb-3 flex items-start gap-2">
                        <FilterIcon id={filter.id} className="mt-0.5 size-4 shrink-0 text-slate-500" />
                        <div className="min-w-0">
                          <h4 className="wrap-break-word text-sm font-semibold">{filter.name}</h4>
                          <p className="text-xs text-slate-500">{filter.groupName ? `Набор состояний (${filter.options.length})` : "Системный"}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Button variant="outline" size="sm" className="h-8 text-slate-600" onClick={() => setDetails(filter.id)}>Настроить</Button>
                        {visibilityControl(filter)}
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      </DialogContent>}
    </Dialog>
  );
}
