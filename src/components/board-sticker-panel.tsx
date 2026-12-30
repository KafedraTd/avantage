"use client";

import * as Popover from "@radix-ui/react-popover";
import { ArrowLeft, BarChart3, CalendarDays, ChevronDown, Funnel, Pencil, Plus, Settings, Tag, UserCircle, UserPlus, X } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { DateCalendar, todayDate } from "@/components/deadline-picker";
import { StickerChip, stickerTone } from "@/components/sticker-icon";
import { TaskTemplateSettings } from "@/components/task-template-settings";
import { PublicLinkSettings } from "@/components/public-link-settings";
import { TransferRuleSettings } from "@/components/transfer-rule-settings";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { currentTimeZone, formatDeadline, type DateRange } from "@/lib/deadlines";
import { stickerColors, type StickerFilter } from "@/lib/sticker-filters";
import type { BoardColumn, BoardGeneralSettings, Profile, ProjectMember, Sticker, StickerAutomation, SystemStickerAutomation, SystemStickerGroup, Task, TaskTemplate, TaskTransferRule } from "@/lib/types";
import { cn } from "@/lib/utils";

type PanelProps = {
  boardName: string;
  filters: StickerFilter[];
  hidden: string[];
  selection: string[];
  deadlineRange: DateRange | null;
  automations: Map<string, StickerAutomation>;
  systemAutomations: Map<SystemStickerGroup, SystemStickerAutomation>;
  canManage: boolean;
  onManageMembers?: () => void;
  onSelect: (id: string, options: string[]) => void;
  onClear: () => void;
  onCreate: (value: { groupName: string; name: string; color: string; inheritIcon?: boolean }) => Promise<void>;
  onEdit: (sticker?: Sticker) => void;
  onVisibility: (id: string, visible: boolean) => Promise<void>;
  onDeadlineRange: (range: DateRange | null) => void;
  onAutomation: (rule: StickerAutomation | SystemStickerAutomation) => Promise<void>;
  projectId: string;
  columns: BoardColumn[];
  templates: TaskTemplate[];
  transferRules: TaskTransferRule[];
  tasks: Task[];
  members: ProjectMember[];
  profiles: Profile[];
  stickers: Sticker[];
  backgroundUrl: string | null;
  generalSettings: BoardGeneralSettings;
  onGeneralSettings: (patch: GeneralSettingsInput) => Promise<void>;
  onBackgroundSave: (url: string | null, forAll: boolean) => Promise<void>;
  onBackgroundSearch: (query: string) => Promise<BackgroundResult[]>;
  onTemplateSaved: (template: TaskTemplate) => void;
  onTemplateDeleted: (templateId: string) => void;
  onTransferRuleSaved: (rule: TaskTransferRule) => void;
  onTransferRuleDeleted: (ruleId: string) => void;
  pinLabelOptions: string[];
  customLists: { id: string; name: string; items: string[] }[];
  onCustomLists: (lists: { id: string; name: string; items: string[] }[]) => Promise<void>;
  onPinLabelOptions: (options: string[]) => Promise<void>;
};

export type BackgroundResult = { id: string; title: string; url: string; thumbnail: string; creator: string; license: string };

type GeneralSettingsInput = Partial<{
  moveCompletedEnabled: boolean;
  moveCompletedColumnId: string | null;
  completeOnMoveEnabled: boolean;
  completeOnMoveColumnIds: string[];
  archiveCompleted: boolean;
  showColumnTaskCount: boolean;
  showCommentCount: boolean;
  showTaskId: boolean;
}>;

function FilterIcon({ id, className = "size-3.5" }: { id: string; className?: string }) {
  const Icon = id === "assignee" ? UserCircle : id === "deadline" ? CalendarDays : id === "priority" ? BarChart3 : Tag;
  return <Icon className={className} aria-hidden />;
}

function OptionLabel({ id, label, color, sticker }: { id: string; label: string; color?: string; sticker?: Sticker }) {
  if (sticker) return <StickerChip sticker={sticker} />;
  return (
    <span className="sticker-chip inline-flex h-6 min-w-0 max-w-full items-center gap-1 rounded-lg border border-transparent px-1.5 text-xs leading-4" style={color ? stickerTone(color) : undefined}>
      <FilterIcon id={id} />
      <span className="truncate">{label}</span>
    </span>
  );
}

function AddState({ groupName, onCreate, inheritIcon = false }: { groupName: string; onCreate: PanelProps["onCreate"]; inheritIcon?: boolean }) {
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
      await onCreate({ groupName, name: name.trim(), color, inheritIcon });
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
  onManageMembers?: () => void;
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
                <OptionLabel id={filter.id} label={option.label} color={option.color} sticker={option.sticker} />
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

function DeadlineFilter({ value, onChange }: { value: DateRange | null; onChange: PanelProps["onDeadlineRange"] }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [month, setMonth] = useState(() => `${todayDate().slice(0, 7)}-01`);

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) return;
    setStart(value?.start ?? null);
    setEnd(value?.end ?? null);
    setMonth(`${(value?.start ?? todayDate()).slice(0, 7)}-01`);
  }

  function select(date: string) {
    if (!start || end) {
      setStart(date);
      setEnd(null);
    } else if (date < start) {
      setStart(date);
      setEnd(start);
    } else {
      setEnd(date);
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={changeOpen}>
      <Popover.Trigger title={value ? formatDeadline(value) : undefined} className={cn("inline-flex h-6 max-w-full items-center gap-1.5 rounded-md border border-slate-200 bg-white px-1.5 text-xs text-slate-600 hover:border-blue-400", (value || open) && "border-blue-400 text-blue-700")}>
        <FilterIcon id="deadline" />
        Дедлайн
        <span className={cn("grid min-w-4 place-items-center rounded bg-slate-200 p-0.5", value && "bg-blue-600 text-white")}><Funnel aria-hidden className="size-3" /></span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content aria-label="Фильтр «Дедлайн»" align="start" sideOffset={6} collisionPadding={10} className="z-40 w-60 max-w-[calc(100vw-20px)] max-h-(--radix-popover-content-available-height) space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
          <h3 className="text-sm font-semibold">Стикер «Дедлайн»</h3>
          <p className="border-t border-slate-100 pt-2 text-sm font-medium">Фильтрация доски</p>
          <p className="text-xs text-slate-500">Выберите диапазон дат для фильтрации доски.</p>
          <DateCalendar month={month} onMonthChange={setMonth} selected={{ start, end }} onSelect={select} />
          {start && <p className="text-center text-xs text-slate-600">{formatDeadline({ start, end: end ?? start })}</p>}
          <div className="flex justify-between gap-1">
            <Button size="sm" variant="ghost" disabled={!value && !start} onClick={() => { onChange(null); setOpen(false); }}>Сбросить</Button>
            <Button size="sm" disabled={!start} onClick={() => { if (start) { onChange({ start, end: end ?? start }); setOpen(false); } }}>Применить</Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function StickerAutomationSettings({ boardName, filter, rule, onSave }: {
  boardName: string;
  filter: StickerFilter;
  rule?: StickerAutomation | SystemStickerAutomation;
  onSave: PanelProps["onAutomation"];
}) {
  const systemGroup = filter.groupName ? null : filter.id as SystemStickerGroup;
  const defaultValue = rule ? ("group" in rule ? rule.defaultValue : rule.defaultStickerId) : null;
  const timeZone = rule && "group" in rule && rule.timeZone ? rule.timeZone : currentTimeZone();
  const options = systemGroup === "assignee"
    ? [{ id: "creator", label: "Автор задачи", sticker: undefined }, ...filter.options.filter((option) => option.id !== "assignee:none").map((option) => ({ ...option, id: option.id.slice("assignee:".length) }))]
    : systemGroup === "priority"
      ? filter.options.filter((option) => option.id !== "priority:none").map((option) => ({ ...option, id: option.id.slice("priority:".length) }))
      : filter.options;
  const [required, setRequired] = useState(rule?.requireOnCreate ?? false);
  const [automatic, setAutomatic] = useState(defaultValue !== null);
  const [defaultId, setDefaultId] = useState(defaultValue ?? (systemGroup === "deadline" ? "1" : ""));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const validDefault = systemGroup === "deadline"
    ? /^(?:0|[1-9]\d{0,2})$/.test(defaultId) && Number(defaultId) <= 365
    : options.some((option) => option.id === defaultId);
  const changed = required !== Boolean(rule?.requireOnCreate) || (automatic ? defaultId : null) !== defaultValue;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || !changed || (automatic && !validDefault)) return;
    setPending(true);
    setError("");
    try {
      if (systemGroup) {
        await onSave({ group: systemGroup, requireOnCreate: required, defaultValue: automatic ? defaultId : null, timeZone: automatic && systemGroup === "deadline" ? timeZone : null });
      } else if (filter.groupName) {
        await onSave({ groupName: filter.groupName, requireOnCreate: required, defaultStickerId: automatic ? defaultId : null });
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить автоматизацию");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-slate-200 p-4">
      <h3 className="wrap-break-word text-base font-semibold">Автоматизация стикера «{filter.name}» на доске «{boardName}»</h3>
      <fieldset disabled={pending} className="space-y-2 text-sm">
        <legend className="pb-2 text-slate-600">При создании задачи</legend>
        <label className="flex items-center gap-2"><input type="checkbox" className="size-4 shrink-0 accent-blue-600" checked={required} onChange={(event) => setRequired(event.target.checked)} /> Требовать указать значение</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="size-4 shrink-0 accent-blue-600" checked={automatic} onChange={(event) => setAutomatic(event.target.checked)} /> Присваивать значение автоматически при создании задачи</label>
        <div className="pl-6">
          {systemGroup === "deadline" ? (
            <div className="space-y-1">
              <label className="flex flex-wrap items-center gap-2">Дней от создания задачи
                <Input type="number" min={0} max={365} step={1} aria-label="Дней от создания задачи" value={automatic ? defaultId : ""} disabled={!automatic || pending} onChange={(event) => setDefaultId(event.target.value)} className="h-8 w-24" />
              </label>
              {automatic && <p className="text-xs text-slate-500">Часовой пояс: {timeZone}</p>}
            </div>
          ) : <Select value={automatic && validDefault ? defaultId : ""} disabled={!automatic || pending} onValueChange={setDefaultId}>
            <SelectTrigger aria-label="Состояние по умолчанию" className="h-8 w-full max-w-[380px]"><SelectValue placeholder="Выберите состояние" /></SelectTrigger>
            <SelectContent>{options.map((option) => <SelectItem key={option.id} value={option.id}>{option.sticker ? <StickerChip sticker={option.sticker} /> : option.label}</SelectItem>)}</SelectContent>
          </Select>}
        </div>
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <Button size="sm" disabled={pending || !changed || (automatic && !validDefault)}>Сохранить автоматизацию</Button>
    </form>
  );
}


function SettingCheckbox({ title, description, checked, disabled = false, soon = false, onChange, children }: {
  title: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  soon?: boolean;
  onChange?: (checked: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <label className={cn("flex cursor-pointer items-start gap-2 text-sm", disabled && "cursor-not-allowed opacity-55")}>
        <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-blue-600" checked={checked} disabled={disabled} onChange={(event) => onChange?.(event.target.checked)} />
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2 font-medium text-slate-800">{title}{soon && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">скоро</span>}</span>
          {description && <span className="mt-1 block text-xs leading-4 text-slate-500">{description}</span>}
        </span>
      </label>
      {children}
    </div>
  );
}


function AppearanceBoardSettings({ backgroundUrl, canShare, onSave, onSearch }: { backgroundUrl: string | null; canShare: boolean; onSave: PanelProps["onBackgroundSave"]; onSearch: PanelProps["onBackgroundSearch"] }) {
  const [forAll, setForAll] = useState(canShare);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<BackgroundResult[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function save(url: string | null) {
    setPending(true);
    setError("");
    try {
      await onSave(url, forAll);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить фон");
    } finally {
      setPending(false);
    }
  }

  async function search(text: string) {
    const value = text.trim();
    if (!value) return;
    setQuery(value);
    setPending(true);
    setError("");
    try {
      setResults(await onSearch(value));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось найти фоны");
    } finally {
      setPending(false);
    }
  }

  async function upload(file: File) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Не удалось прочитать изображение"));
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error("Недопустимое изображение"));
        image.onload = () => {
          const scale = Math.min(1, 1920 / image.width);
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(image.width * scale);
          canvas.height = Math.round(image.height * scale);
          canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        image.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
    if (dataUrl.length > 1450000) throw new Error("Изображение слишком большое. Выберите файл меньшего размера.");
    await save(dataUrl);
  }

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h3 className="text-sm font-semibold">Фон доски</h3>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-blue-600" checked={forAll} disabled={!canShare} onChange={(event) => setForAll(event.target.checked)} />
          <span>Выбрать фон этой доски для всех пользователей</span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file).catch((problem) => setError(problem instanceof Error ? problem.message : "Не удалось загрузить фон"));
        }} />
        <button type="button" disabled={pending} onClick={() => fileInputRef.current?.click()} className="text-sm font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50">Загрузить свой фон</button>
        {backgroundUrl && <button type="button" disabled={pending} onClick={() => void save(null)} className="text-sm text-slate-500 hover:text-slate-700">Убрать фон</button>}
      </div>
      <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void search(query); }}>
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="gradient, clouds, landscape…" className="h-8 max-w-md" />
        <Button type="submit" size="sm" disabled={pending || !query.trim()}>Найти</Button>
      </form>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">Примеры поиска</span>
        {["gradient", "clouds", "landscape", "ocean", "cat", "autumn", "abstract"].map((sample) => <button key={sample} type="button" onClick={() => void search(sample)} className="text-blue-600 underline decoration-dotted underline-offset-2 hover:text-blue-700">{sample}</button>)}
      </div>
      {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      {results.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {results.map((image) => (
            <button key={image.id} type="button" disabled={pending} onClick={() => void save(image.url)} className="group overflow-hidden rounded-xl border border-slate-200 bg-slate-100 text-left shadow-sm hover:border-blue-400 disabled:opacity-60">
              {/* eslint-disable-next-line @next/next/no-img-element -- external backgrounds are user-selected stock images */}
              <img src={image.thumbnail} alt={image.title} className="h-28 w-full object-cover transition group-hover:scale-[1.02]" loading="lazy" />
              <span className="block truncate px-2 py-1 text-[11px] text-slate-500">{image.creator || image.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function GeneralBoardSettings({ columns, settings, onSave }: { columns: BoardColumn[]; settings: BoardGeneralSettings; onSave: PanelProps["onGeneralSettings"] }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function save(patch: GeneralSettingsInput) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await onSave(patch);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить настройки");
    } finally {
      setPending(false);
    }
  }

  function toggleCompleteColumn(columnId: string, checked: boolean) {
    const existingIds = settings.complete_on_move_column_ids.filter((id) => columns.some((column) => column.id === id));
    const next = checked
      ? [...new Set([...existingIds, columnId])]
      : existingIds.filter((id) => id !== columnId);
    void save({ completeOnMoveEnabled: true, completeOnMoveColumnIds: next });
  }

  return (
    <div className="max-w-3xl space-y-6">
      <section className="space-y-4">
        <h3 className="text-sm font-semibold">Настройки автоматизации:</h3>
        <SettingCheckbox
          title="Переносить задачу в колонку при выполнении"
          description="Выполненные задачи будут автоматически перенесены в выбранную колонку"
          checked={settings.move_completed_enabled}
          onChange={(checked) => void save({ moveCompletedEnabled: checked })}
        >
          {settings.move_completed_enabled && (
            <div className="pl-6">
              <Select value={settings.move_completed_column_id ?? ""} disabled={pending} onValueChange={(value) => void save({ moveCompletedEnabled: true, moveCompletedColumnId: value })}>
                <SelectTrigger aria-label="Колонка для выполненных задач" className="h-8 w-full max-w-72"><SelectValue placeholder="Выбрать колонку" /></SelectTrigger>
                <SelectContent>{columns.map((column) => <SelectItem key={column.id} value={column.id}>{column.title}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
        </SettingCheckbox>
        <SettingCheckbox
          title="Выполнять задачи при перемещении"
          description="Выберите одну или несколько колонок, при переносе в которые задачи будут автоматически выполняться"
          checked={settings.complete_on_move_enabled}
          onChange={(checked) => void save({ completeOnMoveEnabled: checked })}
        >
          {settings.complete_on_move_enabled && (
            <div className="ml-6 grid max-w-xl gap-1 rounded-lg border border-slate-200 p-2 sm:grid-cols-2">
              {columns.map((column) => (
                <label key={column.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                  <input type="checkbox" className="size-4 accent-blue-600" checked={settings.complete_on_move_column_ids.includes(column.id)} disabled={pending} onChange={(event) => toggleCompleteColumn(column.id, event.target.checked)} />
                  <span className="truncate">{column.title}</span>
                </label>
              ))}
              {columns.length === 0 && <p className="px-2 py-1 text-xs text-slate-500">Сначала создайте колонку.</p>}
            </div>
          )}
        </SettingCheckbox>
        <SettingCheckbox
          title="Устанавливать картинку из чата в качестве обложки"
          description="Последняя загруженная в чат картинка станет обложкой задачи. Настройка не затронет загруженные вручную обложки."
          checked={false}
          disabled
          soon
        />
        <SettingCheckbox
          title="Архивировать выполненные задачи"
          description="Задачи автоматически будут перенесены в архив после выполнения. Задачи, выполненные до включения настройки, не будут перемещены в архив."
          checked={settings.archive_completed}
          onChange={(checked) => void save({ archiveCompleted: checked })}
        />
        <SettingCheckbox
          title="Скрывать выполненные подзадачи"
          description="Выполненные подзадачи будут автоматически скрываться на доске и в карточке задачи."
          checked={false}
          disabled
          soon
        />
      </section>
      <section className="space-y-4 border-t border-slate-200 pt-5">
        <h3 className="text-sm font-semibold">Настройки отображения:</h3>
        <SettingCheckbox
          title="Время, которое задачи провели в колонках"
          description="Отображать время, которое задачи провели в колонках."
          checked={false}
          disabled
          soon
        />
        <SettingCheckbox title="Количество задач в колонках" checked={settings.show_column_task_count} onChange={(checked) => void save({ showColumnTaskCount: checked })} />
        <SettingCheckbox title="Количество сообщений на карточках задач" checked={settings.show_comment_count} onChange={(checked) => void save({ showCommentCount: checked })} />
        <SettingCheckbox title="ID на карточке задачи" checked={settings.show_task_id} onChange={(checked) => void save({ showTaskId: checked })} />
      </section>
      {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}


function PinLabelDirectorySettings({ options, onSave }: { options: string[]; onSave: (options: string[]) => Promise<void> }) {
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function persist(next: string[]) {
    setPending(true);
    setError("");
    try {
      await onSave(next);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить справочник");
    } finally {
      setPending(false);
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    const value = name.trim();
    if (!value || pending) return;
    if (options.some((option) => option.toLowerCase() === value.toLowerCase())) return setError("Такое название уже есть в справочнике");
    setName("");
    await persist([...options, value].sort((left, right) => left.localeCompare(right, "ru")));
  }

  return <div className="max-w-2xl space-y-4">
    <div>
      <h3 className="text-sm font-semibold">Названия закрепления сообщений</h3>
      <p className="mt-1 text-sm text-slate-500">Эти варианты предлагаются в выпадающем списке при закреплении сообщения. Пользователь по-прежнему может ввести своё название.</p>
    </div>
    <form onSubmit={(event) => void add(event)} className="flex gap-2">
      <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Новое название закрепа" maxLength={60} className="h-9" />
      <Button type="submit" size="sm" disabled={pending || !name.trim()} className="h-9"><Plus className="size-4" /> Добавить</Button>
    </form>
    {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
    <div className="flex flex-wrap gap-2">
      {options.map((option) => <span key={option} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm">
        {option}
        <button type="button" aria-label={`Удалить название ${option}`} disabled={pending} onClick={() => void persist(options.filter((item) => item !== option))} className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-slate-200 disabled:opacity-50"><X className="size-3.5" /></button>
      </span>)}
      {!options.length && <p className="text-sm text-slate-500">Справочник пуст. Пользователю доступен только свободный ввод.</p>}
    </div>
  </div>;
}

function CustomListsSettings({ lists, onSave }: { lists: { id: string; name: string; items: string[] }[]; onSave: (lists: { id: string; name: string; items: string[] }[]) => Promise<void> }) {
  const [newName, setNewName] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function persist(next: { id: string; name: string; items: string[] }[]) {
    setPending(true);
    setError("");
    try {
      await onSave(next);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить перечень");
    } finally {
      setPending(false);
    }
  }

  async function createList(event: FormEvent) {
    event.preventDefault();
    const name = newName.trim();
    if (!name || pending) return;
    if (lists.some((list) => list.name.toLowerCase() === name.toLowerCase())) return setError("Перечень с таким названием уже есть");
    setNewName("");
    await persist([...lists, { id: `list-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, name, items: [] }].sort((a, b) => a.name.localeCompare(b.name, "ru")));
  }

  async function addItem(listId: string) {
    const value = (drafts[listId] ?? "").trim();
    if (!value || pending) return;
    const list = lists.find((entry) => entry.id === listId);
    if (!list) return;
    if (list.items.some((item) => item.toLowerCase() === value.toLowerCase())) return setError(`В перечне «${list.name}» уже есть такой элемент`);
    setDrafts((current) => ({ ...current, [listId]: "" }));
    await persist(lists.map((entry) => entry.id === listId ? { ...entry, items: [...entry.items, value].sort((a, b) => a.localeCompare(b, "ru")) } : entry));
    requestAnimationFrame(() => { document.getElementById(`new-item-${listId}`)?.focus(); });
  }

  async function removeItem(listId: string, item: string) {
    if (pending) return;
    await persist(lists.map((entry) => entry.id === listId ? { ...entry, items: entry.items.filter((existing) => existing !== item) } : entry));
  }

  async function renameList(listId: string) {
    const value = (drafts[`rename-${listId}`] ?? "").trim();
    const list = lists.find((entry) => entry.id === listId);
    if (!value || !list || value === list.name || pending) return;
    if (lists.some((entry) => entry.id !== listId && entry.name.toLowerCase() === value.toLowerCase())) return setError("Перечень с таким названием уже есть");
    await persist(lists.map((entry) => entry.id === listId ? { ...entry, name: value } : entry));
    setDrafts((current) => ({ ...current, [`rename-${listId}`]: "" }));
  }

  return <div className="max-w-2xl space-y-4">
    <div>
      <h3 className="text-sm font-semibold">Перечни доски</h3>
      <p className="mt-1 text-sm text-slate-500">Свои перечни с элементами. Они доступны при добавлении меток к этапам задач (иконка-дерево на карточке задачи).</p>
    </div>
    <form onSubmit={(event) => void createList(event)} className="flex gap-2">
      <Input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Название нового перечня" maxLength={80} className="h-9" />
      <Button type="submit" size="sm" disabled={pending || !newName.trim()} className="h-9 shrink-0"><Plus className="size-4" /> Создать перечень</Button>
    </form>
    {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
    {lists.map((list) => <section key={list.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
      <div className="flex items-center gap-2">
        <Input
          value={drafts[`rename-${list.id}`] ?? list.name}
          onChange={(event) => setDrafts((current) => ({ ...current, [`rename-${list.id}`]: event.target.value }))}
          onBlur={() => void renameList(list.id)}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void renameList(list.id); } }}
          maxLength={80}
          aria-label={`Название перечня ${list.name}`}
          className="h-8 max-w-xs text-sm font-semibold"
        />
        <button type="button" aria-label={`Удалить перечень ${list.name}`} disabled={pending} onClick={() => void persist(lists.filter((entry) => entry.id !== list.id))} className="cursor-pointer rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"><X className="size-4" /></button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {list.items.map((item) => <span key={item} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
          {item}
          <button type="button" aria-label={`Удалить элемент ${item}`} disabled={pending} onClick={() => void removeItem(list.id, item)} className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-slate-200 disabled:opacity-50"><X className="size-3" /></button>
        </span>)}
        {!list.items.length && <p className="text-xs text-slate-400">Элементов пока нет.</p>}
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void addItem(list.id); }} className="flex gap-2">
        <Input id={`new-item-${list.id}`} value={drafts[list.id] ?? ""} onChange={(event) => setDrafts((current) => ({ ...current, [list.id]: event.target.value }))} placeholder="Новый элемент" maxLength={120} className="h-8 text-xs" />
        <Button type="submit" size="sm" variant="outline" disabled={pending || !(drafts[list.id] ?? "").trim()} className="h-8 shrink-0 text-xs"><Plus className="size-3.5" /> Добавить</Button>
      </form>
    </section>)}
    {!lists.length && <p className="text-sm text-slate-500">Перечней пока нет — создайте первый.</p>}
  </div>;
}

function DirectoriesSettings({ pinLabelOptions, onPinLabelOptions, customLists, onCustomLists }: { pinLabelOptions: string[]; onPinLabelOptions: (options: string[]) => Promise<void>; customLists: { id: string; name: string; items: string[] }[]; onCustomLists: (lists: { id: string; name: string; items: string[] }[]) => Promise<void> }) {
  return <div className="space-y-8">
    <CustomListsSettings key={customLists.map((list) => `${list.id}:${list.name}:${list.items.join(",")}`).join("\u001e")} lists={customLists} onSave={onCustomLists} />
    <div className="border-t border-slate-200 pt-6">
      <PinLabelDirectorySettings key={pinLabelOptions.join("\u001f")} options={pinLabelOptions} onSave={onPinLabelOptions} />
    </div>
  </div>;
}

export function BoardStickerPanel({ boardName, filters, hidden, selection, deadlineRange, automations, systemAutomations, canManage, onSelect, onClear, onCreate, onEdit, onVisibility, onManageMembers, onDeadlineRange, onAutomation, columns, projectId, templates, transferRules, tasks, members, profiles, stickers, backgroundUrl, generalSettings, onGeneralSettings, onBackgroundSave, onBackgroundSearch, onTemplateSaved, onTemplateDeleted, onTransferRuleSaved, onTransferRuleDeleted, pinLabelOptions, onPinLabelOptions, customLists, onCustomLists }: PanelProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [section, setSection] = useState<"general" | "appearance" | "stickers" | "directories" | "link" | "templates" | "transfer">(canManage ? "stickers" : "appearance");
  const [details, setDetails] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [pendingFilter, setPendingFilter] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState("");
  const shown = filters.filter((filter) => !hidden.includes(filter.id));
  const hasSelection = shown.some((filter) => filter.id === "deadline" ? deadlineRange !== null : filter.options.some((option) => selection.includes(option.id)));
  const currentFilter = filters.find((filter) => filter.id === details);
  function ruleFor(filter: StickerFilter) {
    return filter.groupName ? automations.get(filter.groupName) : systemAutomations.get(filter.id as SystemStickerGroup);
  }
  const currentRule = currentFilter ? ruleFor(currentFilter) : undefined;
  const currentDefault = currentRule ? ("group" in currentRule ? currentRule.defaultValue : currentRule.defaultStickerId) : null;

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
      <ToggleSwitch
        label={`Показывать фильтр «${filter.name}» на доске`}
        checked={visible}
        disabled={pendingFilter !== null}
        onChange={(checked) => void changeVisibility(filter.id, checked)}
      />
    );
  }

  return (
    <Dialog open={settingsOpen} onOpenChange={(open) => { setSettingsOpen(open); if (open) { setDetails(null); setSettingsError(""); } }}>
      <div className="mb-2 flex flex-wrap items-start gap-2" aria-label="Фильтры доски">
        <div className="flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-slate-100/95 p-1 shadow-sm">
          <DialogTrigger asChild><button type="button" aria-label="Настройки доски" title="Настройки доски" className="grid size-6 place-items-center rounded-md text-slate-600 hover:bg-white"><Settings className="size-4" /></button></DialogTrigger>
          {shown.slice(0, expanded ? undefined : 4).map((filter) => filter.id === "deadline" ? (
            <DeadlineFilter key={filter.id} value={deadlineRange} onChange={onDeadlineRange} />
          ) : (
            <FilterDropdown key={filter.id} filter={filter} selected={filter.options.filter((option) => selection.includes(option.id)).map((option) => option.id)} canManage={canManage} onSelect={onSelect} onConfigure={configure} onCreate={onCreate} />
          ))}
          {shown.length > 4 && <button type="button" aria-expanded={expanded} className="flex h-6 items-center gap-1 rounded-md bg-white px-1.5 text-xs text-slate-600 hover:text-blue-700" onClick={() => setExpanded(!expanded)}><ChevronDown className={cn("size-3.5", expanded && "rotate-180")} /> {expanded ? "Свернуть" : `Ещё ${shown.length - 4}`}</button>}
          {canManage && <button type="button" aria-label="Создать группу стикеров" title="Создать группу стикеров" className="grid size-6 place-items-center rounded-md text-slate-600 hover:bg-white hover:text-blue-700" onClick={() => onEdit()}><Plus className="size-4" /></button>}
        </div>
        {hasSelection && <button type="button" className="flex h-8 items-center gap-1 rounded-lg bg-white/95 px-2 text-xs text-slate-700 hover:text-blue-700" onClick={onClear}><X className="size-3.5" /> Сбросить фильтры</button>}
      </div>

      <DialogContent className="flex h-[min(42rem,90dvh)] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-slate-200 px-6 py-5 pr-12">
          <DialogTitle className="wrap-break-word leading-tight">Настройки доски «{boardName}»</DialogTitle>
          <DialogDescription className="sr-only">Настройте фильтры, состояния стикеров и автоматизацию этой доски.</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <aside className="shrink-0 border-b border-slate-200 p-3 sm:w-48 sm:border-r sm:border-b-0">
            {[
              ["general", "Основные", canManage],
              ["appearance", "Внешний вид", true],
              ["stickers", "Стикеры", canManage],
              ["directories", "Перечни", canManage],
              ["link", "Доступ по ссылке", canManage],
              ["transfer", "Передача задач", canManage],
              ["templates", "Шаблоны задач", canManage],
            ].map(([id, label, enabled]) => (
              <button key={id as string} type="button" disabled={!enabled} onClick={() => { if (id === "general" || id === "appearance" || id === "stickers" || id === "directories" || id === "templates" || id === "transfer" || id === "link") setSection(id); if (id === "stickers") setDetails(null); }} className={cn("mb-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium", (section === id || (id === "stickers" && section === "stickers")) ? "bg-slate-100" : "text-slate-600 hover:bg-slate-50", !enabled && "cursor-not-allowed opacity-45")}>
                <Tag className="size-4 text-slate-500" /> <span className="flex-1">{label as string}</span>{!enabled && <span className="text-[10px] text-slate-400">скоро</span>}
              </button>
            ))}
          </aside>
          <section className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
            {settingsError && <p role="alert" className="mb-3 rounded bg-red-50 p-2 text-sm text-red-700">{settingsError}</p>}
            {section === "general" ? (
              <GeneralBoardSettings columns={columns} settings={generalSettings} onSave={onGeneralSettings} />
            ) : section === "appearance" ? (
              <AppearanceBoardSettings backgroundUrl={backgroundUrl} canShare={canManage} onSave={onBackgroundSave} onSearch={onBackgroundSearch} />
            ) : section === "directories" ? (
              <DirectoriesSettings pinLabelOptions={pinLabelOptions} onPinLabelOptions={onPinLabelOptions} customLists={customLists ?? []} onCustomLists={onCustomLists} />
            ) : section === "link" ? (
              <PublicLinkSettings projectId={projectId} columns={columns} />
            ) : section === "transfer" ? (
              <TransferRuleSettings projectId={projectId} rules={transferRules} columns={columns} onSaved={onTransferRuleSaved} onDeleted={onTransferRuleDeleted} />
            ) : section === "templates" ? (
              <TaskTemplateSettings projectId={projectId} templates={templates} tasks={tasks} members={members} profiles={profiles} stickers={stickers} onSaved={onTemplateSaved} onDeleted={onTemplateDeleted} />
            ) : currentFilter ? (
              <div className="space-y-4">
                <button type="button" className="flex items-center gap-1 text-sm text-blue-600 hover:underline" onClick={() => setDetails(null)}><ArrowLeft className="size-4" /> Назад к списку стикеров доски</button>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Стикер «{currentFilter.name}»</h3>
                  <div className="flex items-center gap-2 text-xs text-slate-500">{currentFilter.id === "assignee" && onManageMembers && <Button type="button" size="sm" variant="outline" onClick={onManageMembers}><UserPlus className="size-4" /> Участники</Button>}<span>На панели</span>{visibilityControl(currentFilter)}</div>
                </div>
                <StickerAutomationSettings
                  key={`${currentFilter.id}:${currentRule?.requireOnCreate}:${currentDefault}`}
                  boardName={boardName}
                  filter={currentFilter}
                  rule={currentRule}
                  onSave={onAutomation}
                />
                <div className="space-y-1 rounded-xl border border-slate-200 p-3">
                  {currentFilter.groupName && <>
                    <h3 className="wrap-break-word text-base font-semibold">Изменение стикера «{currentFilter.name}»</h3>
                    <p className="text-sm text-slate-500">Изменения применятся ко всем задачам этой доски с этим стикером.</p>
                  </>}
                  <p className="pb-1 text-sm text-slate-500">{currentFilter.groupName ? "Состояния" : currentFilter.id === "deadline" ? "Дата или период дат из задачи" : "Значения из полей задачи"}</p>
                  {currentFilter.options.map((option) => (
                    <div key={option.id} className="flex items-center gap-2 text-sm">
                      <OptionLabel id={currentFilter.id} label={option.label} color={option.color} sticker={option.sticker} />
                      {option.sticker && <button type="button" aria-label={`Изменить «${option.label}»`} onClick={() => onEdit(option.sticker)} className="rounded p-1 text-slate-500 hover:bg-slate-100"><Pencil className="size-3.5" /></button>}
                    </div>
                  ))}
                  {currentFilter.groupName && <AddState key={currentFilter.id} groupName={currentFilter.groupName} onCreate={onCreate} inheritIcon />}
                </div>
              </div>
            ) : (
              <>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Стикеры и автоматизация</h3>
                  <button type="button" onClick={() => onEdit()} className="flex items-center gap-1 text-sm text-blue-600 hover:underline"><Plus className="size-4" /> Создать группу</button>
                </div>
                <div className="grid gap-2 md:grid-cols-2">
                  {filters.map((filter) => {
                    const rule = ruleFor(filter);
                    const defaultValue = rule ? ("group" in rule ? rule.defaultValue : rule.defaultStickerId) : null;
                    return (
                    <article key={filter.id} className="min-w-0 rounded-xl border border-slate-200 p-3 shadow-xs">
                      <div className="mb-3 flex items-start gap-2">
                        <FilterIcon id={filter.id} className="mt-0.5 size-4 shrink-0 text-slate-500" />
                        <div className="min-w-0">
                          <h4 className="wrap-break-word text-sm font-semibold">{filter.name}</h4>
                          <p className="text-xs text-slate-500">{filter.groupName ? "Набор состояний" : "Системный"}</p>
                        </div>
                        <span className="ml-auto shrink-0 text-xs text-slate-600">Автоматизации: ({Number(Boolean(rule?.requireOnCreate)) + Number(defaultValue !== null)})</span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Button variant="outline" size="sm" className="h-8 text-slate-600" onClick={() => setDetails(filter.id)}>Настроить</Button>
                        {visibilityControl(filter)}
                      </div>
                    </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
