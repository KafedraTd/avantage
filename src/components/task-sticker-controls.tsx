"use client";

import * as Popover from "@radix-ui/react-popover";
import { BarChart3, Bell, Building2, CalendarDays, Check, CircleDashed, Clock, FileSignature, PenLine, PinOff, Plus, ScrollText, Settings, Stamp, Tag, Timer, UserCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useOnlineUsers } from "@/lib/presence";
import { DeadlinePanel } from "@/components/deadline-picker";
import { StickerChip, StickerIcon } from "@/components/sticker-icon";
import { Input } from "@/components/ui/input";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { fromZonedTime } from "date-fns-tz";
import { currentTimeZone, formatDeadline, type DeadlineValue } from "@/lib/deadlines";
import type { CustomsDeclaration, Profile, ProjectMember, Sticker } from "@/lib/types";
import { customsOfficeByCode, customsOffices } from "@/lib/customs-offices";
import { cn, initials } from "@/lib/utils";

type StickerActions = {
  assignedIds: string[];
  onChange: (sticker: Sticker, assigned: boolean) => Promise<void>;
  onSettings?: (group: string, trigger: HTMLButtonElement | null) => void;
};

type MemberDirectory = {
  members: ProjectMember[];
  profilesById: Map<string, Profile>;
  onManageMembers?: () => void;
};

export type CardStickerGroup = { id: string; name: string; groupName?: string; options: Sticker[] };

const popupClass = "z-[60] max-h-(--radix-popover-content-available-height) max-w-[calc(100vw-20px)] overflow-y-auto rounded-lg border border-slate-200 bg-white py-2 text-sm text-slate-900 shadow-lg";
const groupPopupClass = `${popupClass} w-[280px]`;
const assigneePopupClass = `${popupClass} w-[304px] overflow-hidden`;
const iconActionClass = "grid size-5 shrink-0 place-items-center rounded text-slate-500 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50";
const cardButtonFocus = "focus-visible:outline-2 focus-visible:outline-blue-500";
const groupRowClass = "group/sticker-row flex min-h-8 w-full items-center gap-2 px-3 text-left hover:bg-blue-600 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500";
export function assigneeColor(userId: string) {
  let hash = 2166136261;
  for (const char of userId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  const hue = (hash * 137.508) % 360;
  const saturation = 58 + ((hash >>> 8) % 18);
  const lightness = 40 + ((hash >>> 16) % 10);
  return `hsl(${hue.toFixed(1)} ${saturation}% ${lightness}%)`;
}

function profileLabel(profile?: Profile) {
  return profile?.full_name || profile?.email || "Участник";
}

export function AssigneeAvatar({ userId, profile, className }: { userId: string; profile?: Profile; className?: string }) {
  const name = profileLabel(profile);
  const online = useOnlineUsers().has(userId);
  return (
    <span
      aria-hidden
      title={`${name}${online ? " — онлайн" : ""}`}
      className={cn("relative grid size-6 shrink-0 place-items-center overflow-hidden rounded-full border border-white text-[10px] font-semibold leading-none text-white shadow-sm", online && "ring-2 ring-emerald-500", className)}
      style={{ backgroundColor: assigneeColor(userId) }}
    >
      {initials(profile?.full_name, profile?.email) || name.slice(0, 1).toUpperCase()}
      <img
        src={`/api/users/${userId}/avatar`}
        alt=""
        className="absolute inset-0 h-full w-full rounded-full object-cover"
        onError={(e) => { e.currentTarget.style.display = "none"; }}
      />
    </span>
  );
}

function memberDepartment(members: ProjectMember[], userId: string) {
  return members.find((member) => member.user_id === userId)?.department || "Основной отдел";
}

function GroupActions({ group, options, current, assignedIds, onChange, onSettings, onClose, focusFirst = false }: Omit<StickerActions, "onSettings"> & {
  group: string;
  options: Sticker[];
  current?: Sticker;
  onClose: () => void;
  onSettings?: () => void;
  focusFirst?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function change(sticker: Sticker, assigned: boolean) {
    setPending(true);
    setError("");
    try {
      await onChange(sticker, assigned);
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось обновить стикер задачи");
    } finally {
      setPending(false);
    }
  }

  return (
    <div aria-busy={pending}>
      <div className="flex items-center gap-2 px-3 pt-1 pb-2">
        <span className="min-w-0 flex-1 truncate font-semibold" title={group}>Стикер «{group}»</span>
        {onSettings && <button type="button" title="Настройки стикера" aria-label="Настройки стикера" disabled={pending} onClick={onSettings} className={`${iconActionClass} hover:text-blue-700`}><Settings aria-hidden className="size-4" /></button>}
        {current && <button type="button" title="Открепить стикер" aria-label="Открепить стикер" disabled={pending} onClick={() => void change(current, false)} className={`${iconActionClass} hover:text-red-600`}><PinOff aria-hidden className="size-4" /></button>}
      </div>
      <div className="max-h-[250px] overflow-y-auto">
        {options.length === 0 && <p className="px-3 py-2 text-slate-500">Нет доступных состояний</p>}
        {options.map((sticker, index) => (
          <button key={sticker.id} type="button" autoFocus={focusFirst && index === 0} className="flex min-h-8 w-full items-center gap-2 px-3 text-left hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50" aria-pressed={assignedIds.includes(sticker.id)} disabled={pending} onClick={() => void change(sticker, true)}>
            <StickerChip sticker={sticker} />
            {assignedIds.includes(sticker.id) && <Check aria-hidden className="ml-auto size-4 shrink-0 text-blue-600" />}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="px-3 py-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

function AssigneeActions({ group, options, current, assignedIds, onChange, onClose, focusFirst = false, members, profilesById, onManageMembers }: Omit<StickerActions, "onSettings"> & {
  group: string;
  options: Sticker[];
  current?: Sticker;
  onClose: () => void;
  focusFirst?: boolean;
} & MemberDirectory) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLowerCase();
  const visibleOptions = options.filter((sticker) => {
    const userId = sticker.id.slice("assignee:".length);
    const text = `${sticker.name} ${memberDepartment(members, userId)}`.toLowerCase();
    return !normalized || text.includes(normalized);
  });

  async function change(sticker: Sticker, assigned: boolean) {
    setPending(true);
    setError("");
    try {
      await onChange(sticker, assigned);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось обновить исполнителей");
    } finally {
      setPending(false);
    }
  }

  function manageMembers() {
    onClose();
    onManageMembers?.();
  }

  return (
    <div aria-busy={pending}>
      <div className="flex items-center gap-2 px-3 pt-1 pb-2">
        <span className="min-w-0 flex-1 truncate font-semibold" title={group}>Стикер «{group}»</span>
        {onManageMembers && <button type="button" title="Участники проекта" aria-label="Участники проекта" disabled={pending} onClick={manageMembers} className={`${iconActionClass} hover:text-blue-700`}><Settings aria-hidden className="size-4" /></button>}
        {current && <button type="button" title="Открепить стикер" aria-label="Открепить стикер" disabled={pending} onClick={() => void change(current, false).then(onClose)} className={`${iconActionClass} hover:text-red-600`}><PinOff aria-hidden className="size-4" /></button>}
      </div>
      <div className="px-2 pb-1">
        <Input autoFocus={focusFirst} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Поиск по списку (имя, отдел)" aria-label="Поиск по списку (имя, отдел)" className="h-6 border-slate-200 text-xs" />
      </div>
      <div className="sticky top-0 z-10 grid h-5 grid-cols-[minmax(0,1fr)_104px_32px] items-center border-y border-slate-100 bg-slate-50 px-2 text-[11px] font-semibold text-slate-500">
        <span className="pl-7">Имя</span><span>Отдел</span><span />
      </div>
      <div className="h-[190px] overflow-y-auto">
        {visibleOptions.length === 0 && <p className="px-3 py-3 text-xs text-slate-500">Участники не найдены</p>}
        {visibleOptions.map((sticker) => {
          const userId = sticker.id.slice("assignee:".length);
          const assigned = assignedIds.includes(sticker.id);
          const profile = profilesById.get(userId);
          return (
            <button key={sticker.id} type="button" className="grid min-h-8 w-full grid-cols-[minmax(0,1fr)_104px_32px] items-center px-2 text-left text-xs hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50" aria-pressed={assigned} disabled={pending} onClick={() => void change(sticker, !assigned)}>
              <span className="flex min-w-0 items-center gap-1 pr-1">
                <AssigneeAvatar userId={userId} profile={profile} className="size-5 text-[9px]" />
                <span className="truncate">{profileLabel(profile)}</span>
              </span>
              <span className="truncate pr-1 text-[11px] text-slate-500">{memberDepartment(members, userId)}</span>
              <span className="grid place-items-center">{assigned && <Check aria-hidden className="size-4 text-blue-600" />}</span>
            </button>
          );
        })}
      </div>
      {error && <p role="alert" className="px-3 py-1 text-xs text-red-700">{error}</p>}
      {onManageMembers && <div className="border-t border-slate-200 p-1">
        <button type="button" className="flex h-8 w-full items-center gap-1.5 rounded px-2 text-left text-xs text-blue-700 hover:bg-blue-50" onClick={manageMembers}><Plus aria-hidden className="size-4" /> Добавить сотрудников в проект</button>
      </div>}
    </div>
  );
}

function declarationText(value: CustomsDeclaration) {
  return `${value.officeCode}/${value.date}/${value.number} - ${value.goodsCount}`;
}

function parseDeclarationInput(input: string): Pick<CustomsDeclaration, "officeCode" | "date" | "number"> | null {
  const match = input.trim().replace(/\s+/g, " ").match(/^(\d{8})\s*\/\s*(\d{6})\s*\/\s*(\d{1,7})$/);
  if (!match) return null;
  const [, officeCode, date, number] = match;
  const day = Number(date.slice(0, 2));
  const month = Number(date.slice(2, 4));
  const year = 2000 + Number(date.slice(4, 6));
  const actual = new Date(Date.UTC(year, month - 1, day));
  if (actual.getUTCFullYear() !== year || actual.getUTCMonth() !== month - 1 || actual.getUTCDate() !== day) return null;
  if (!customsOfficeByCode(officeCode)) return null;
  return { officeCode, date, number: number.padStart(7, "0") };
}

function hasCompleteDeclarationNumber(input: string) {
  return /^\d{8}\s*\/\s*\d{6}\s*\/\s*\d{7}$/.test(input.trim().replace(/\s+/g, " "));
}

function parseGoodsCount(input: string) {
  if (!/^\d{1,3}$/.test(input.trim())) return null;
  const value = Number(input);
  return value >= 1 && value <= 999 ? value : null;
}


function parseMoneyInput(raw: string): number {
  const cleaned = raw.replace(/\s/g, "");
  if (!cleaned) return 0;
  let normalized: string;
  if (cleaned.includes(",") && cleaned.includes(".")) {
    // the rightmost separator is the decimal one; the other groups thousands
    if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = cleaned.replace(/,/g, "");
    }
  } else if (cleaned.includes(",")) {
    normalized = cleaned.replace(",", ".");
  } else if ((cleaned.match(/\./g) ?? []).length > 1) {
    normalized = cleaned.replace(/\./g, "");
  } else {
    normalized = cleaned;
  }
  const value = Number(normalized);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function CustomsDeclarationEditor({ value, onSave, onClose }: { value: CustomsDeclaration | null; onSave: (value: CustomsDeclaration | null) => Promise<void>; onClose: () => void }) {
  const initialOffice = value ? customsOfficeByCode(value.officeCode) : undefined;
  const [officeQuery, setOfficeQuery] = useState(value && initialOffice ? `${value.officeCode} — ${initialOffice.name}` : "");
  const [internal, setInternal] = useState(Boolean(value?.internal));
  const [declarationInput, setDeclarationInput] = useState(value ? `${value.officeCode}/${value.date}/${value.number}` : "");
  const [goodsInputValue, setGoodsInputValue] = useState(value ? String(value.goodsCount) : "");
  const [services, setServices] = useState<{ name: string; cost: string }[]>((value?.services ?? []).map((sv) => ({ name: sv.name, cost: sv.cost ? String(sv.cost).replace(".", ",") : "" })));
  const [serviceDirectory, setServiceDirectory] = useState<{ id: string; name: string; price: number }[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const goodsInput = useRef<HTMLInputElement>(null);
  const movedFocus = useRef(false);
  const normalized = officeQuery.trim().toLowerCase();
  const offices = customsOffices.filter((office) => !normalized || `${office.code} — ${office.name}`.toLowerCase().includes(normalized) || `${office.code} ${office.name}`.toLowerCase().includes(normalized)).slice(0, 24);
  const parsed = parseDeclarationInput(declarationInput);
  const goodsCount = parseGoodsCount(goodsInputValue);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/services", { cache: "no-store" }).then(async (r) => r.ok ? await r.json() as { services?: { id: string; name: string; price: number }[] } : {}).then((d) => {
      if (!cancelled) setServiceDirectory(d.services ?? []);
    }).catch(() => null);
    return () => { cancelled = true; };
  }, []);

  function changeDeclaration(rawNext: string) {
    let next = rawNext.replace(/\/{2,}/g, "/");
    // auto-insert "/" after 8 office-code digits and after 6 date digits while typing
    const digits = (part: string) => part.replace(/\D/g, "");
    if (!rawNext.includes(" ") || rawNext.length > declarationInput.length) {
      const segments = next.split("/");
      if (segments.length >= 1) {
        const office = digits(segments[0]);
        if (segments.length === 1 && office.length === 8 && rawNext.length > declarationInput.length && !rawNext.endsWith("/")) {
          next = `${office}/`;
        } else if (segments.length >= 2) {
          const dateDigits = digits(segments[1]);
          if (segments.length === 2 && segments[0].replace(/\D/g, "").length === 8 && dateDigits.length === 6 && rawNext.length > declarationInput.length && !rawNext.endsWith("/")) {
            next = `${segments[0]}/${dateDigits}/`;
          }
        }
      }
    }
    setDeclarationInput(next);
    if (parseDeclarationInput(next) && hasCompleteDeclarationNumber(next)) {
      if (!movedFocus.current) {
        movedFocus.current = true;
        goodsInput.current?.focus();
      }
    } else {
      movedFocus.current = false;
    }
  }

  function chooseOffice(code: string, name: string) {
    setOfficeQuery(`${code} — ${name}`);
    setDeclarationInput((current) => {
      const input = current.trim();
      const withOffice = input.match(/^(?:\d{0,8}\s*)?\/\s*(\d{6})\s*\/\s*(\d{1,7})$/);
      if (withOffice) return `${code}/${withOffice[1]}/${withOffice[2]}`;
      const withoutOffice = input.match(/^(\d{6})\s*\/\s*(\d{1,7})$/);
      if (withoutOffice) return `${code}/${withoutOffice[1]}/${withoutOffice[2]}`;
      if (!input) return code;
      return `${code}/${input.replace(/^\/+/, "")}`;
    });
  }

  async function save() {
    if (goodsCount === null) return setError("Количество товаров должно быть от 1 до 999");
    if (!parsed) return setError("Введите номер в формате xxxxxxxx/ddmmyy/nnnnnnn");
    setPending(true);
    setError("");
    try {
      await onSave({
        ...parsed!,
        conditionalRelease: value?.conditionalRelease ?? false,
        internal,
        goodsCount,
        services: services.filter((sv) => sv.name.trim()).map((sv) => ({ name: sv.name.trim(), cost: parseMoneyInput(sv.cost) })),
      });
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить номер ДТ");
    } finally {
      setPending(false);
    }
  }

  async function clear() {
    setPending(true);
    try {
      await onSave(null);
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось удалить номер ДТ");
    } finally {
      setPending(false);
    }
  }

  return <div className="w-[350px] p-3" aria-busy={pending} onKeyDown={(event) => {
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      const firstOffice = offices[0];
      if (event.target.placeholder === "Код или название" && event.target.value.trim() && firstOffice && !declarationInput.trim().startsWith(firstOffice.code)) {
        chooseOffice(firstOffice.code, firstOffice.name);
        return;
      }
      void save();
    }
  }}>
    <div className="mb-3 flex items-center justify-between">
      <p className="font-semibold">Номер ДТ</p>
      <button
        type="button"
        role="switch"
        aria-checked={internal}
        title="Внутренний номер — присваивается программой (Альта-ГТД, СТМ) до регистрации ДТ таможенным органом. Такие номера не попадают в «Финансы — Расчёт стоимости»"
        onClick={() => setInternal((v) => !v)}
        className={cn("inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50", internal ? "justify-end bg-blue-600" : "justify-start bg-slate-300")}
      >
        <span className="h-3 w-3 rounded-full bg-white shadow" />
      </button>
      <span className="ml-1 mr-auto text-xs text-slate-500">Внутр. номер</span>
    </div>
    <label className="mb-2 block text-xs font-medium text-slate-600">Таможенный орган
      <Input value={officeQuery} onChange={(event) => setOfficeQuery(event.target.value)} placeholder="Код или название" className="mt-1 h-8" />
    </label>
    <div className="mb-3 max-h-32 overflow-y-auto rounded-lg border border-slate-200">
      {offices.map((office) => <button key={office.code} type="button" onClick={() => chooseOffice(office.code, office.name)} className="block w-full cursor-pointer px-2 py-1.5 text-left text-xs hover:bg-blue-50"><span className="font-mono font-semibold">{office.code}</span> <span>{office.name}</span></button>)}
      {!offices.length && <p className="px-2 py-2 text-xs text-slate-500">Таможенный орган не найден</p>}
    </div>
    <div className="mb-3 grid grid-cols-[minmax(0,1fr)_76px] gap-2">
      <label className="block text-xs font-medium text-slate-600">Номер ДТ
        <Input value={declarationInput} onChange={(event) => changeDeclaration(event.target.value)} onPaste={(event) => {
          const text = event.clipboardData.getData("text").trim();
          if (!text) return;
          if (/^\d{20}$/.test(text)) {
            // bare 20 digits: insert the required slashes
            event.preventDefault();
            changeDeclaration(`${text.slice(0, 8)}/${text.slice(8, 14)}/${text.slice(14)}`);
          } else if (/^\d{8}\/\d{6}\/\d{1,7}$/.test(text)) {
            event.preventDefault();
            changeDeclaration(text);
          } else if (/^\d{6,20}$/.test(text) || text.includes("/")) {
            // malformed number: block and show the expected format
            event.preventDefault();
            setError("Номер ДТ должен быть в формате xxxxxxxx/ddmmyy/nnnnnnn — с двумя разделителями «/»");
          }
        }} placeholder="10802040/021226/1110000" className="mt-1 h-9 font-mono text-sm" />
      </label>
      <label className="block text-xs font-medium text-slate-600">Товаров
        <Input ref={goodsInput} inputMode="numeric" value={goodsInputValue} onChange={(event) => setGoodsInputValue(event.target.value)} placeholder="999" className="mt-1 h-9 font-mono text-sm" />
      </label>
    </div>
    <div className="mb-3 border-t border-slate-200 pt-3">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-medium text-slate-600" title="Услуги, оказанные в связи с этой ДТ (СВХ, досмотр и т.п.) — попадают в «Перевыставление услуг» карточки расчёта стоимости">Услуги по ДТ, руб.</span>
        <button type="button" onClick={() => setServices((cur) => [...cur, { name: "", cost: "" }])} className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] text-blue-600 hover:bg-blue-50">+ услуга</button>
      </div>
      <div className="space-y-1.5">
        {services.map((svc, svcIndex) => (
          <div key={svcIndex} className="grid grid-cols-[minmax(0,1fr)_84px_20px] items-center gap-1.5">
            <ServiceSuggest
              value={svc.name}
              directory={serviceDirectory}
              inputId={`dt-service-${svcIndex}`}
              onChange={(name) => setServices((cur) => cur.map((item, i) => i === svcIndex ? { ...item, name } : item))}
            />
            <Input
              inputMode="decimal"
              value={svc.cost}
              placeholder="0,00"
              title="Стоимость услуги, руб."
              className="h-7 text-right text-xs"
              onChange={(event) => setServices((cur) => cur.map((item, i) => i === svcIndex ? { ...item, cost: event.target.value.replace(/[^\d,.]/g, "") } : item))}
            />
            <button type="button" aria-label="Убрать услугу" onClick={() => setServices((cur) => cur.filter((_, i) => i !== svcIndex))} className="cursor-pointer text-slate-400 hover:text-red-600">×</button>
          </div>
        ))}
        {!services.length && <p className="text-[11px] text-slate-400">Нет услуг — добавьте, если по ДТ были расходы</p>}
      </div>
    </div>
    {parsed && goodsCount !== null ? <p className="mb-3 rounded-lg bg-slate-100 px-2 py-1.5 font-mono text-xs">{internal ? "внутр. " : ""}{declarationText({ ...parsed, goodsCount })}</p> : null}
    {error && <p role="alert" className="mb-2 text-xs text-red-700">{error}</p>}
    <div className="flex items-center justify-between gap-2">
      {value ? <button type="button" disabled={pending} onClick={() => void clear()} className="cursor-pointer rounded-lg px-2 py-1.5 text-xs text-red-700 hover:bg-red-50">Удалить номер</button> : <span />}
      <div className="flex gap-1"><button type="button" disabled={pending} onClick={onClose} className="cursor-pointer rounded-lg px-2 py-1.5 text-xs hover:bg-slate-100">Отмена</button><button type="button" disabled={pending} onClick={() => void save()} className="cursor-pointer rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">Сохранить</button></div>
    </div>
  </div>;
}

function AttachedSticker({ group, sticker, options, open, onOpenChange, onSettings, restoreFocus, members, profilesById, onManageMembers, celebrating, assigneeRoles, ...actions }: StickerActions & MemberDirectory & {
  group: CardStickerGroup;
  sticker: Sticker;
  options: Sticker[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  restoreFocus: () => void;
  celebrating?: boolean;
  assigneeRoles?: (userId: string) => string[];
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const openingSettings = useRef(false);
  const assignee = group.id === "assignee";
  const userId = assignee ? sticker.id.slice("assignee:".length) : "";
  const content = assignee ? (
    <AssigneeActions {...actions} members={members} profilesById={profilesById} onManageMembers={onManageMembers} group={group.name} options={options} current={sticker} onClose={() => onOpenChange(false)} />
  ) : (
    <GroupActions {...actions} group={group.name} options={options} current={sticker} onClose={() => onOpenChange(false)} onSettings={group.groupName && onSettings ? (() => {
      openingSettings.current = true;
      onOpenChange(false);
      onSettings(group.groupName!, trigger.current);
    }) : undefined} />
  );

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger ref={trigger} type="button" title={assignee && assigneeRoles ? `${sticker.name}: ${assigneeRoles(userId).join(", ") || group.name}` : `${group.name}: ${sticker.name}`} aria-label={`Стикер «${sticker.name}»`} className={assignee ? `relative inline-flex rounded-full hover:ring-2 hover:ring-blue-400 ${cardButtonFocus}` : `inline-flex max-w-full rounded-lg ${cardButtonFocus}`}>
        {assignee ? <AssigneeAvatar userId={userId} profile={profilesById.get(userId)} /> : <span className={celebrating ? "sticker-celebrate" : "inline-flex max-w-full"}><StickerChip sticker={sticker} /></span>}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={`Стикеры «${group.name}»`}
          className={assignee ? assigneePopupClass : groupPopupClass}
          sideOffset={6}
          align="start"
          collisionPadding={10}
          onCloseAutoFocus={(event) => {
            if (openingSettings.current) event.preventDefault();
            else if (!trigger.current) restoreFocus();
            openingSettings.current = false;
          }}
        >
          {content}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

type OpenMenu = { kind: "add"; group?: string; deadline?: boolean; customs?: boolean; customer?: boolean; contract?: boolean } | { kind: "attached"; stickerId: string } | { kind: "deadline" } | { kind: "customs"; index: number } | { kind: "column-time" } | { kind: "customer" } | { kind: "contract" };

export function formatColumnDuration(ms: number) {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  if (totalMinutes < 60) return `${totalMinutes}м`;
  const hours = Math.floor(totalMinutes / 60);
  if (hours < 24) return `${hours}ч ${totalMinutes % 60}м`;
  const days = Math.floor(hours / 24);
  return `${days}д ${hours % 24}ч ${totalMinutes % 60}м`;
}

function formatColumnDurationShort(ms: number) {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  if (totalMinutes < 60) return `${totalMinutes}м`;
  const hours = Math.floor(totalMinutes / 60);
  if (hours < 24) return `${hours}ч ${totalMinutes % 60}м`;
  const days = Math.floor(hours / 24);
  return `${days}д ${hours % 24}ч`;
}

export function TaskStickerControls({ groups, hidden, deadline, customsDeclarations = [], completed = false, onDeadlineChange, onCustomsDeclarationChange, onSettings, onChange, assignedIds, members, profilesById, onManageMembers, assigneeRoles, columnEnteredAt, archivedAt, columnTimeHidden = false, onColumnTimeVisibility, customerName = "", onCustomerChange, contractId = null, contractNumber = "", contractDate = null, onContractChange }: Omit<StickerActions, "onChange"> & MemberDirectory & {
  customerName?: string;
  onCustomerChange?: (name: string | null) => Promise<void>;
  contractId?: string | null;
  contractNumber?: string;
  contractDate?: string | null;
  onContractChange?: (id: string | null) => Promise<void>;
  groups: CardStickerGroup[];
  hidden: string[];
  deadline: DeadlineValue;
  customsDeclarations?: CustomsDeclaration[];
  completed?: boolean;
  onDeadlineChange: (deadline: DeadlineValue) => Promise<void>;
  onCustomsDeclarationChange: (values: CustomsDeclaration[], base: CustomsDeclaration[]) => Promise<void>;
  onChange: (group: CardStickerGroup, sticker: Sticker, assigned: boolean) => Promise<void>;
  assigneeRoles?: (userId: string) => string[];
  columnEnteredAt?: string | null;
  archivedAt?: string | null;
  columnTimeHidden?: boolean;
  onColumnTimeVisibility?: (hidden: boolean) => Promise<void>;
}) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [celebratingId, setCelebratingId] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const deadlineTrigger = useRef<HTMLButtonElement>(null);
  const skipAddFocus = useRef(false);
  const addGroup = menu?.kind === "add" && menu.group ? groups.find((group) => group.id === menu.group) : undefined;
  const newDeadline = menu?.kind === "add" && menu.deadline;
  const newCustoms = menu?.kind === "add" && menu.customs;
  const newCustomer = menu?.kind === "add" && menu.customer;
  const newContract = menu?.kind === "add" && menu.contract;

  const [customerColor, setCustomerColor] = useState<string | null>(null);
  useEffect(() => {
    if (!customerName) { setCustomerColor(null); return; }
    let cancelled = false;
    fetch("/api/counterparties", { cache: "no-store" }).then(async (r) => r.ok ? await r.json() as { counterparties?: { name: string; color?: string }[] } : {}).then((d) => {
      if (cancelled) return;
      const match = (d.counterparties ?? []).find((c) => c.name.toLowerCase() === customerName.toLowerCase());
      setCustomerColor(match?.color && /^#[0-9a-fA-F]{6}$/.test(match.color) ? match.color : null);
    }).catch(() => null);
    return () => { cancelled = true; };
  }, [customerName]);
  const visibleGroups = groups.filter((group) => !hidden.includes(group.id));
  const canAddDeadline = !hidden.includes("deadline");
  const assigneeGroup = groups.find((group) => group.id === "assignee");
  const assignedAssignees = assigneeGroup?.options.filter((sticker) => assignedIds.includes(sticker.id)) ?? [];
  const attachedGroups = groups.filter((group) => group.id !== "assignee");
  const directory = { members, profilesById, onManageMembers };

  async function saveDeclarationAt(index: number | null, value: CustomsDeclaration | null) {
    const base = customsDeclarations;
    if (index === null) {
      if (!value) return;
      await onCustomsDeclarationChange([...base, value], base);
      return;
    }
    const next = value === null
      ? base.filter((_, itemIndex) => itemIndex !== index)
      : base.map((item, itemIndex) => itemIndex === index ? value : item);
    await onCustomsDeclarationChange(next, base);
  }

  async function changeSticker(group: CardStickerGroup, sticker: Sticker, assigned: boolean) {
    await onChange(group, sticker, assigned);
    if (!assigned) return;
    setCelebratingId(sticker.id);
    window.setTimeout(() => setCelebratingId((current) => current === sticker.id ? null : current), 1400);
  }

  function groupActions(group: CardStickerGroup) {
    if (group.id === "assignee") {
      return <AssigneeActions
        key={group.id}
        assignedIds={assignedIds}
        onChange={(sticker, assigned) => changeSticker(group, sticker, assigned)}
        group={group.name}
        options={group.options}
        focusFirst
        onClose={() => setMenu((current) => current?.kind === "add" && current.group === group.id ? null : current)}
        {...directory}
      />;
    }
    return <GroupActions
      key={group.id}
      assignedIds={assignedIds}
      onChange={(sticker, assigned) => changeSticker(group, sticker, assigned)}
      group={group.name}
      options={group.options}
      focusFirst
      onClose={() => setMenu((current) => current?.kind === "add" && current.group === group.id ? null : current)}
      onSettings={onSettings && group.groupName ? (() => {
        skipAddFocus.current = true;
        setMenu(null);
        // eslint-disable-next-line react-hooks/refs -- the callback reads the trigger only after a click
        onSettings(group.groupName!, trigger.current);
      }) : undefined}
    />;
  }

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const zone = deadline.timeZone || currentTimeZone();
  const zoned = (date: string, time: string) => fromZonedTime(`${date}T${time}:00`, zone);
  const startAt = deadline.start ? zoned(deadline.start, deadline.startTime || "00:00") : null;
  const endAt = deadline.end ? zoned(deadline.end, deadline.endTime || "23:59") : null;
  const progress = startAt && endAt && endAt > startAt ? Math.max(0, Math.min(100, ((now.getTime() - startAt.getTime()) / (endAt.getTime() - startAt.getTime())) * 100)) : 0;
  let remindAt: Date | null = null;
  if (deadline.end && deadline.reminderMinutes != null) {
    if (deadline.reminderMinutes >= 1440) {
      const reminderDate = new Date(`${deadline.end}T00:00:00.000Z`);
      reminderDate.setUTCDate(reminderDate.getUTCDate() - deadline.reminderMinutes / 1440);
      remindAt = zoned(reminderDate.toISOString().slice(0, 10), deadline.endTime || "09:00");
    } else if (deadline.endTime) {
      remindAt = new Date(zoned(deadline.end, deadline.endTime).getTime() - deadline.reminderMinutes * 60_000);
    }
  }
  const overdue = Boolean(endAt && now > endAt && !completed);
  const reminderStarted = Boolean(remindAt && now >= remindAt && !overdue && !completed);
  const reminderUrgency = remindAt && endAt && endAt > remindAt ? Math.max(0, Math.min(1, (endAt.getTime() - now.getTime()) / (endAt.getTime() - remindAt.getTime()))) : 1;

  return (
    <div className="contents" onClick={(event) => event.stopPropagation()}>
      {customerName && onCustomerChange && (
        <Popover.Root open={menu?.kind === "customer"} onOpenChange={(open) => setMenu((current) => open ? { kind: "customer" } : current?.kind === "customer" ? null : current)}>
          <Popover.Trigger type="button" aria-label={`Заказчик: ${customerName}`} title={`Заказчик: ${customerName}`} className={`-order-3 mb-1 flex h-6 w-full basis-full items-center gap-1 rounded-lg border border-indigo-700 bg-indigo-600 px-1.5 text-[11px] font-bold uppercase tracking-wide text-white shadow-sm hover:bg-indigo-500 ${cardButtonFocus}`}>
            <Building2 aria-hidden className="size-3.5 shrink-0 text-indigo-200" />
            {customerColor && <span aria-hidden className="size-3 shrink-0 rounded-full border border-white/60" style={{ backgroundColor: customerColor }} />}
            <span className="max-w-[180px] truncate">{customerName}</span>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content aria-label="Стикер «Заказчик»" className={`${popupClass} w-max`} sideOffset={6} align="start" collisionPadding={10}>
              <CustomerEditor value={customerName} onSave={async (name) => { await onCustomerChange(name); setMenu(null); }} onClose={() => setMenu(null)} />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
      {contractId && contractNumber && onContractChange && (
        <Popover.Root open={menu?.kind === "contract"} onOpenChange={(open) => setMenu((current) => open ? { kind: "contract" } : current?.kind === "contract" ? null : current)}>
          <Popover.Trigger type="button" aria-label={`Договор: ${contractNumber}`} title={`Договор №${contractNumber}${contractDate ? ` от ${contractDate.split("-").reverse().join(".")}` : ""}`} className={`-order-2 mb-1 flex h-6 w-full basis-full items-center gap-1 rounded-lg border border-indigo-700 bg-indigo-600 px-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-indigo-500 ${cardButtonFocus}`}>
            <FileSignature aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">№{contractNumber}{contractDate ? ` от ${contractDate.split("-").reverse().join(".")}` : ""}</span>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content aria-label="Стикер «Договор»" className={`${popupClass} w-max`} sideOffset={6} align="start" collisionPadding={10}>
              <ContractEditor contractId={contractId} customerName={customerName} onSave={async (id) => { await onContractChange(id); setMenu(null); }} onClose={() => setMenu(null)} />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
      {customsDeclarations.map((declaration, declarationIndex) => (
        <Popover.Root key={`${declaration.officeCode}/${declaration.date}/${declaration.number}-${declarationIndex}`} open={menu?.kind === "customs" && menu.index === declarationIndex} onOpenChange={(open) => setMenu((current) => open ? { kind: "customs", index: declarationIndex } : current?.kind === "customs" && current.index === declarationIndex ? null : current)}>
          <Popover.Trigger type="button" aria-label={declaration.internal ? `Внутренний номер ДТ: ${declarationText(declaration)}` : `Номер ДТ: ${declarationText(declaration)}`} className={declaration.internal
            ? `-order-1 mb-1 flex h-6 w-full basis-full items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-1.5 py-0 font-mono text-[13px] font-semibold leading-none text-amber-900 shadow-sm hover:bg-amber-100 ${cardButtonFocus}`
            : `-order-1 mb-1 flex h-6 w-full basis-full items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-1.5 py-0 font-mono text-[13px] font-semibold leading-none text-slate-900 shadow-sm hover:bg-slate-100 ${cardButtonFocus}`}>
            {declaration.internal
              ? <PenLine aria-hidden className="size-4 shrink-0 text-amber-600" />
              : declaration.conditionalRelease ? <span title="Условный выпуск"><Timer aria-hidden className="size-4 shrink-0 text-slate-500" /></span> : <Stamp aria-hidden className="size-4 shrink-0 text-slate-500" />}
            {declaration.internal
              ? <span className="inline-flex h-4 items-center rounded bg-amber-500 px-0.5 text-[10px] font-bold leading-none text-white">ВН</span>
              : <span className="inline-flex h-4 items-center rounded bg-slate-600 px-0.5 text-[10px] font-bold leading-none text-white">ДТ</span>}
            <span className="truncate">{declarationText(declaration)}</span>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content aria-label="Стикер «Номер ДТ»" className={`${popupClass} w-max`} sideOffset={6} align="start" collisionPadding={10}>
              <CustomsDeclarationEditor value={declaration} onSave={(value) => saveDeclarationAt(declarationIndex, value)} onClose={() => setMenu((current) => current?.kind === "customs" ? null : current)} />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      ))}
      {columnEnteredAt && !columnTimeHidden && !hidden.includes("column-time") && (() => {
        const start = new Date(columnEnteredAt).getTime();
        if (Number.isNaN(start)) return null;
        const end = archivedAt ? new Date(archivedAt).getTime() : now.getTime();
        const elapsed = Math.max(0, end - start);
        const label = `В колонке: ${formatColumnDuration(elapsed)}${archivedAt ? " — счёт остановлен (архив)" : ""}`;
        return (
          <Popover.Root open={menu?.kind === "column-time"} onOpenChange={(open) => setMenu((current) => open ? { kind: "column-time" } : current?.kind === "column-time" ? null : current)}>
            <Popover.Trigger type="button" title={label} aria-label={label} className={`inline-flex h-6 max-w-full cursor-pointer items-center gap-1 rounded-lg border px-1.5 text-xs shadow-sm ${archivedAt ? "border-slate-300 bg-slate-100 text-slate-500" : "border-emerald-200 bg-emerald-50 text-emerald-800"} ${cardButtonFocus}`}>
              <Clock aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{formatColumnDurationShort(elapsed)}</span>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content aria-label="Стикер «Время в колонке»" className={`${popupClass} w-max`} sideOffset={6} align="start" collisionPadding={10}>
                <div className="px-3 py-1">
                  <p className="pb-2 font-semibold">Время в колонке</p>
                  <p className="pb-2 text-xs text-slate-500">{label}</p>
                  {onColumnTimeVisibility && <button type="button" className="flex min-h-8 w-full items-center gap-2 rounded px-2 text-left text-xs text-red-700 hover:bg-red-50" onClick={() => { void onColumnTimeVisibility(true).then(() => setMenu(null)); }}>
                    <PinOff aria-hidden className="size-4" /> Открепить стикер
                  </button>}
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        );
      })()}
      {deadline.end && (
        <Popover.Root open={menu?.kind === "deadline"} onOpenChange={(open) => setMenu((current) => open ? { kind: "deadline" } : current?.kind === "deadline" ? null : current)}>
          <Popover.Trigger ref={deadlineTrigger} type="button" aria-label={`Дедлайн: ${formatDeadline(deadline)}`} style={{ "--shine-interval": `${(1.2 + reminderUrgency * 4).toFixed(2)}s` } as React.CSSProperties} className={`relative inline-flex h-6 max-w-full items-center gap-1 overflow-hidden rounded-lg border border-blue-200 bg-blue-50 px-1.5 text-xs text-blue-800 shadow-sm hover:bg-blue-100 ${reminderStarted ? "deadline-shine" : ""} ${overdue ? "deadline-overdue" : ""} ${cardButtonFocus}`}>
            {reminderStarted && <span aria-hidden className="absolute inset-0 bg-blue-800/10" />}
            {progress > 0 && <span aria-hidden className="absolute inset-y-0 left-0 bg-blue-800/25" style={{ width: `${progress}%` }} />}
            <CalendarDays aria-hidden className="relative z-10 size-4 shrink-0" />
            <span className="relative z-10 truncate">{formatDeadline(deadline, true)}</span>
            {deadline.reminderMinutes != null && <Bell aria-hidden className="relative z-10 size-3 shrink-0" />}
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content aria-label="Стикер «Дедлайн»" className={`${popupClass} w-max`} sideOffset={6} align="start" collisionPadding={10}
              onCloseAutoFocus={() => { if (!deadlineTrigger.current && document.activeElement === document.body) trigger.current?.focus(); }}>
              <DeadlinePanel deadline={deadline} onSave={onDeadlineChange} onClose={() => setMenu((current) => current?.kind === "deadline" ? null : current)} />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
      {attachedGroups.flatMap((group) => group.options.filter((sticker) => assignedIds.includes(sticker.id)).map((sticker) => (
        <AttachedSticker key={sticker.id} group={group} sticker={sticker} options={group.options} assignedIds={assignedIds} onChange={(next, assigned) => changeSticker(group, next, assigned)} onSettings={onSettings} assigneeRoles={assigneeRoles} {...directory}
          open={menu?.kind === "attached" && menu.stickerId === sticker.id}
          onOpenChange={(open) => setMenu((current) => open ? { kind: "attached", stickerId: sticker.id } : current?.kind === "attached" && current.stickerId === sticker.id ? null : current)}
          restoreFocus={() => trigger.current?.focus()}
          celebrating={celebratingId === sticker.id}
        />
      )))}
      {(canAddDeadline || visibleGroups.length > 0) && <Popover.Root open={menu?.kind === "add"} onOpenChange={(open) => setMenu((current) => open ? { kind: "add" } : current?.kind === "add" ? null : current)}>
        <Popover.Trigger
          ref={trigger}
          type="button"
          data-testid="task-add-sticker-button"
          aria-label="Добавить стикер"
          title="Добавить стикер"
          className={`relative grid size-6 shrink-0 place-items-center rounded-full text-slate-500 hover:text-blue-600 ${cardButtonFocus} [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100 data-[state=open]:opacity-100`}
        >
          <CircleDashed aria-hidden className="absolute size-5" />
          <Plus aria-hidden className="size-3" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            data-testid={addGroup || newDeadline ? undefined : "stickers-menu"}
            aria-label={newContract ? "Стикер «Договор»" : newCustoms ? "Стикер «Номер ДТ»" : newDeadline ? "Стикер «Дедлайн»" : addGroup ? `Стикеры «${addGroup.name}»` : "Прикрепить стикер"}
            className={newDeadline || newCustoms || newCustomer ? `${popupClass} w-max` : addGroup ? (addGroup.id === "assignee" ? assigneePopupClass : groupPopupClass) : `${popupClass} w-fit min-w-[min(190px,calc(100vw-20px))]`}
            sideOffset={6}
            align="start"
            collisionPadding={10}
            onCloseAutoFocus={(event) => {
              if (skipAddFocus.current) event.preventDefault();
              skipAddFocus.current = false;
            }}
          >
            {newContract ? (
              <ContractEditor contractId={null} customerName={customerName} onSave={async (id) => { if (onContractChange) await onContractChange(id); setMenu(null); }} onClose={() => setMenu(null)} />
            ) : newCustoms ? (
              <CustomsDeclarationEditor value={null} onSave={(value) => saveDeclarationAt(null, value)} onClose={() => setMenu((current) => current?.kind === "add" && current.customs ? null : current)} />
            ) : newCustomer && onCustomerChange ? (
              <CustomerEditor value={customerName} onSave={async (name) => { await onCustomerChange(name); setMenu(null); }} onClose={() => setMenu(null)} />
            ) : newDeadline ? (
              <DeadlinePanel deadline={deadline} onSave={onDeadlineChange} onClose={() => setMenu((current) => current?.kind === "add" && current.deadline ? null : current)} />
            ) : addGroup ? groupActions(addGroup) : (
              <div>
                <p className="px-3 pt-1 pb-2 font-semibold">Прикрепить стикер</p>
                {onContractChange && !contractId && <button type="button" className={groupRowClass} onClick={() => setMenu({ kind: "add", contract: true })}>
                  <FileSignature aria-hidden className="size-4 shrink-0 text-slate-500 group-hover/sticker-row:text-white" />
                  Договор
                </button>}
                <button type="button" className={groupRowClass} onClick={() => setMenu({ kind: "add", customs: true })}>
                  <ScrollText aria-hidden className="size-4 shrink-0 text-slate-500 group-hover/sticker-row:text-white" />
                  Номер ДТ
                </button>
                {onCustomerChange && !customerName && <button type="button" className={groupRowClass} onClick={() => setMenu({ kind: "add", customer: true })}>
                  <Stamp aria-hidden className="size-4 shrink-0 text-slate-500 group-hover/sticker-row:text-white" />
                  Заказчик
                </button>}
                {columnTimeHidden && onColumnTimeVisibility && columnEnteredAt && <button type="button" className={groupRowClass} onClick={() => void onColumnTimeVisibility(false).then(() => setMenu(null))}>
                  <Clock aria-hidden className="size-4 shrink-0 text-slate-500 group-hover/sticker-row:text-white" />
                  Время в колонке
                </button>}
                {canAddDeadline && <button type="button" className={groupRowClass} onClick={() => {
                  if (deadline.end) skipAddFocus.current = true;
                  setMenu(deadline.end ? { kind: "deadline" } : { kind: "add", deadline: true });
                }}>
                  <CalendarDays aria-hidden className="size-4 shrink-0 text-slate-500 group-hover/sticker-row:text-white" />
                  Дедлайн
                </button>}
                {visibleGroups.map((group) => {
                  const assigned = group.options.find((sticker) => assignedIds.includes(sticker.id));
                  const icon = group.options.find((sticker) => sticker.icon)?.icon;
                  const GroupIcon = group.id === "priority" ? BarChart3 : group.id === "assignee" ? UserCircle : Tag;
                  return (
                    <button key={group.id} type="button" title={group.name} className={groupRowClass} onClick={() => {
                      if (assigned && group.id !== "assignee") skipAddFocus.current = true;
                      setMenu(assigned && group.id !== "assignee" ? { kind: "attached", stickerId: assigned.id } : { kind: "add", group: group.id });
                    }}>
                      <span className="shrink-0 text-slate-500 group-hover/sticker-row:text-white">
                        {GroupIcon === Tag && group.id !== "priority" && icon ? <StickerIcon name={icon} className="size-4" /> : <GroupIcon aria-hidden className="size-4" />}
                      </span>
                      <span className="max-w-40 truncate">{group.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>}
      {assigneeGroup && assignedAssignees.length > 0 && (
        <div className="isolate ml-auto flex flex-row-reverse items-center self-end pl-2 -space-x-1.5">
          {assignedAssignees.map((sticker, index) => (
            <span key={sticker.id} className="relative inline-flex" style={{ zIndex: assignedAssignees.length - index }}>
              <AttachedSticker group={assigneeGroup} sticker={sticker} options={assigneeGroup.options} assignedIds={assignedIds} onChange={(next, assigned) => changeSticker(assigneeGroup, next, assigned)} onSettings={onSettings} assigneeRoles={assigneeRoles} {...directory}
                open={menu?.kind === "attached" && menu.stickerId === sticker.id}
                onOpenChange={(open) => setMenu((current) => open ? { kind: "attached", stickerId: sticker.id } : current?.kind === "attached" && current.stickerId === sticker.id ? null : current)}
                restoreFocus={() => trigger.current?.focus()}
                celebrating={celebratingId === sticker.id}
              />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}


function CustomerEditor({ value, onSave, onClose }: { value: string; onSave: (name: string | null) => Promise<void>; onClose: () => void }) {
  const [counterparties, setCounterparties] = useState<{ id: string; name: string; color?: string }[]>([]);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/counterparties", { cache: "no-store" }).then(async (r) => r.ok ? await r.json() as { counterparties?: { id: string; name: string; color?: string }[] } : {}).then((d) => {
      if (!cancelled) setCounterparties(d.counterparties ?? []);
    }).catch(() => null);
    return () => { cancelled = true; };
  }, []);

  const filtered = counterparties.filter((c) => !query.trim() || c.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="w-[300px] p-3" aria-busy={pending}>
      <p className="mb-1 font-semibold">Заказчик</p>
      <p className="mb-2 text-[11px] text-slate-500">Выбирается из справочника контрагентов (Финансы → Справочники) и подтягивается в карточку расчёта стоимости.</p>
      <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Поиск контрагента" className="mb-2 h-8 text-xs" />
      <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200">
        {filtered.map((c) => (
          <button key={c.id} type="button" disabled={pending} onClick={() => { setPending(true); void onSave(c.name).finally(() => setPending(false)); }} className="flex w-full cursor-pointer items-center gap-2 px-2 py-1.5 text-left text-xs uppercase hover:bg-blue-50">
            {c.color ? <span className="h-3 w-3 shrink-0 rounded-full border border-black/10" style={{ backgroundColor: c.color }} /> : <span className="h-3 w-3 shrink-0 rounded-full border border-slate-200" />}
            <span className="min-w-0 flex-1 truncate">{c.name}{c.name === value ? " ✓" : ""}</span>
          </button>
        ))}
        {!filtered.length && <p className="px-2 py-2 text-xs text-slate-500">Контрагенты не найдены — добавьте их в Финансы → Справочники</p>}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        {value ? <button type="button" disabled={pending} onClick={() => { setPending(true); void onSave(null).finally(() => setPending(false)); }} className="cursor-pointer rounded-lg px-2 py-1.5 text-xs text-red-700 hover:bg-red-50">Открепить</button> : <span />}
        <button type="button" onClick={onClose} className="cursor-pointer rounded-lg px-2 py-1.5 text-xs hover:bg-slate-100">Закрыть</button>
      </div>
    </div>
  );
}


function ContractEditor({ contractId, customerName, onSave, onClose }: { contractId: string | null; customerName: string; onSave: (id: string | null) => Promise<void>; onClose: () => void }) {
  const [contracts, setContracts] = useState<{ id: string; contractNumber: string; contractDate: string | null; customer: string }[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const url = customerName ? `/api/contracts?customer=${encodeURIComponent(customerName)}` : "/api/contracts";
    fetch(url, { cache: "no-store" }).then(async (r) => r.ok ? await r.json() as { contracts?: { id: string; contractNumber: string; contractDate: string | null; customer: string }[] } : {}).then((d) => {
      if (!cancelled) { setContracts(d.contracts ?? []); setLoaded(true); }
    }).catch(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [customerName]);

  const filtered = contracts.filter((c) => !query.trim() || c.contractNumber.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="w-[300px] p-3" aria-busy={pending}>
      <p className="mb-1 font-semibold">Договор</p>
      <p className="mb-2 text-[11px] text-slate-500">Выбирается из справочника договоров (Финансы → Справочники){customerName ? ` — только договоры заказчика «${customerName}»` : ""}. Подставляется в карточку расчёта стоимости вместе со ставками.</p>
      <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Поиск по номеру" className="mb-2 h-8 text-xs" />
      <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200">
        {filtered.map((c) => (
          <button key={c.id} type="button" disabled={pending} onClick={() => { setPending(true); void onSave(c.id).finally(() => setPending(false)); }} className="flex w-full cursor-pointer items-center gap-2 px-2 py-1.5 text-left text-xs hover:bg-blue-50">
            <span className="min-w-0 flex-1 truncate">№{c.contractNumber}{c.contractDate ? ` от ${c.contractDate}` : ""}{!customerName && c.customer ? ` — ${c.customer}` : ""}{c.id === contractId ? " ✓" : ""}</span>
          </button>
        ))}
        {loaded && !filtered.length && <p className="px-2 py-2 text-xs text-slate-500">Договоры не найдены{customerName ? " у этого заказчика" : ""} — добавьте их в Финансы → Справочники</p>}
        {!loaded && <p className="px-2 py-2 text-xs text-slate-400">Загрузка…</p>}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        {contractId ? <button type="button" disabled={pending} onClick={() => { setPending(true); void onSave(null).finally(() => setPending(false)); }} className="cursor-pointer rounded-lg px-2 py-1.5 text-xs text-red-700 hover:bg-red-50">Открепить</button> : <span />}
        <button type="button" onClick={onClose} className="cursor-pointer rounded-lg px-2 py-1.5 text-xs hover:bg-slate-100">Закрыть</button>
      </div>
    </div>
  );
}


function ServiceSuggest({ value, directory, inputId, onChange }: { value: string; directory: { id: string; name: string; price: number }[]; inputId: string; onChange: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const filtered = directory.filter((d) => d.name.toLowerCase().includes(value.trim().toLowerCase()));

  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  return (
    <div ref={rootRef} className="relative">
      <Input
        id={inputId}
        value={value}
        placeholder="Досмотр, осмотр…"
        autoComplete="off"
        className="h-7 text-xs"
        onFocus={() => setOpen(true)}
        onChange={(event) => { onChange(event.target.value); setOpen(true); setHighlight(0); }}
        onKeyDown={(event) => {
          if (event.key === "Escape") { setOpen(false); event.stopPropagation(); return; }
          if (!open || !filtered.length) return;
          if (event.key === "ArrowDown") { event.preventDefault(); event.stopPropagation(); setHighlight((h) => Math.min(h + 1, filtered.length - 1)); }
          if (event.key === "ArrowUp") { event.preventDefault(); event.stopPropagation(); setHighlight((h) => Math.max(h - 1, 0)); }
          if (event.key === "Enter") {
            event.preventDefault();
            event.stopPropagation();
            onChange(filtered[Math.min(highlight, filtered.length - 1)].name);
            setOpen(false);
          }
        }}
      />
      {open && filtered.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-0.5 max-h-36 overflow-y-auto rounded-md border border-slate-200 bg-white py-0.5 shadow-lg">
          {filtered.map((d, dIndex) => (
            <button
              key={d.id}
              type="button"
              className={`block w-full cursor-pointer px-2 py-1 text-left text-xs hover:bg-blue-50 ${dIndex === highlight ? "bg-blue-100" : ""}`}
              onClick={() => { onChange(d.name); setOpen(false); }}
            >
              {d.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
