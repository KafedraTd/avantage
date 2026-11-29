"use client";

import * as Popover from "@radix-ui/react-popover";
import { BarChart3, Bell, CalendarDays, Check, CircleDashed, PinOff, Plus, Settings, Tag, UserCircle } from "lucide-react";
import { useRef, useState } from "react";
import { DeadlinePanel } from "@/components/deadline-picker";
import { StickerChip, StickerIcon } from "@/components/sticker-icon";
import { formatDeadline, type DeadlineValue } from "@/lib/deadlines";
import type { Sticker } from "@/lib/types";

type StickerActions = {
  assignedIds: string[];
  onChange: (sticker: Sticker, assigned: boolean) => Promise<void>;
  onSettings?: (group: string, trigger: HTMLButtonElement | null) => void;
};

export type CardStickerGroup = { id: string; name: string; groupName?: string; options: Sticker[] };

const popupClass = "z-40 max-h-(--radix-popover-content-available-height) max-w-[calc(100vw-20px)] overflow-y-auto rounded-lg border border-slate-200 bg-white py-2 text-sm text-slate-900 shadow-lg";
const groupPopupClass = `${popupClass} w-[280px]`;
const iconActionClass = "grid size-5 shrink-0 place-items-center rounded text-slate-500 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50";
const cardButtonFocus = "focus-visible:outline-2 focus-visible:outline-blue-500";
const groupRowClass = "group/sticker-row flex min-h-8 w-full items-center gap-2 px-3 text-left hover:bg-blue-600 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500";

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

function AttachedSticker({ group, sticker, options, open, onOpenChange, onSettings, restoreFocus, ...actions }: StickerActions & {
  group: CardStickerGroup;
  sticker: Sticker;
  options: Sticker[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  restoreFocus: () => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const openingSettings = useRef(false);

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger ref={trigger} type="button" title={`${group.name}: ${sticker.name}`} aria-label={`Стикер «${sticker.name}»`} className={`inline-flex max-w-full rounded-lg hover:ring-1 hover:ring-slate-400 ${cardButtonFocus}`}>
        <StickerChip sticker={sticker} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={`Стикеры «${group.name}»`}
          className={groupPopupClass}
          sideOffset={6}
          align="start"
          collisionPadding={10}
          onCloseAutoFocus={(event) => {
            if (openingSettings.current) event.preventDefault();
            else if (!trigger.current) restoreFocus();
            openingSettings.current = false;
          }}
        >
          <GroupActions {...actions} group={group.name} options={options} current={sticker} onClose={() => onOpenChange(false)} onSettings={group.groupName && onSettings ? (() => {
            openingSettings.current = true;
            onOpenChange(false);
            onSettings(group.groupName!, trigger.current);
          }) : undefined} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

type OpenMenu = { kind: "add"; group?: string; deadline?: boolean } | { kind: "attached"; stickerId: string } | { kind: "deadline" };

export function TaskStickerControls({ groups, hidden, deadline, onDeadlineChange, onSettings, onChange, assignedIds }: Omit<StickerActions, "onChange"> & {
  groups: CardStickerGroup[];
  hidden: string[];
  deadline: DeadlineValue;
  onDeadlineChange: (deadline: DeadlineValue) => Promise<void>;
  onChange: (group: CardStickerGroup, sticker: Sticker, assigned: boolean) => Promise<void>;
}) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const deadlineTrigger = useRef<HTMLButtonElement>(null);
  const skipAddFocus = useRef(false);
  const addGroup = menu?.kind === "add" && menu.group ? groups.find((group) => group.id === menu.group) : undefined;
  const newDeadline = menu?.kind === "add" && menu.deadline;
  const visibleGroups = groups.filter((group) => !hidden.includes(group.id));
  const canAddDeadline = !hidden.includes("deadline");

  return (
    <div className="contents" onClick={(event) => event.stopPropagation()}>
      {deadline.end && (
        <Popover.Root open={menu?.kind === "deadline"} onOpenChange={(open) => setMenu((current) => open ? { kind: "deadline" } : current?.kind === "deadline" ? null : current)}>
          <Popover.Trigger ref={deadlineTrigger} type="button" aria-label={`Дедлайн: ${formatDeadline(deadline)}`} className={`inline-flex h-6 max-w-full items-center gap-1 rounded-lg bg-blue-50 px-1.5 text-xs text-blue-800 hover:bg-blue-100 ${cardButtonFocus}`}>
            <CalendarDays aria-hidden className="size-4 shrink-0" />
            <span className="truncate">{formatDeadline(deadline, true)}</span>
            {deadline.reminderMinutes != null && <Bell aria-hidden className="size-3 shrink-0" />}
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content aria-label="Стикер «Дедлайн»" className={`${popupClass} w-max`} sideOffset={6} align="start" collisionPadding={10}
              onCloseAutoFocus={() => { if (!deadlineTrigger.current && document.activeElement === document.body) trigger.current?.focus(); }}>
              <DeadlinePanel deadline={deadline} onSave={onDeadlineChange} onClose={() => setMenu((current) => current?.kind === "deadline" ? null : current)} />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
      {groups.flatMap((group) => group.options.filter((sticker) => assignedIds.includes(sticker.id)).map((sticker) => (
        <AttachedSticker key={sticker.id} group={group} sticker={sticker} options={group.options} assignedIds={assignedIds} onChange={(next, assigned) => onChange(group, next, assigned)} onSettings={onSettings}
          open={menu?.kind === "attached" && menu.stickerId === sticker.id}
          onOpenChange={(open) => setMenu((current) => open ? { kind: "attached", stickerId: sticker.id } : current?.kind === "attached" && current.stickerId === sticker.id ? null : current)}
          restoreFocus={() => trigger.current?.focus()}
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
            aria-label={newDeadline ? "Стикер «Дедлайн»" : addGroup ? `Стикеры «${addGroup.name}»` : "Прикрепить стикер"}
            className={newDeadline ? `${popupClass} w-max` : addGroup ? groupPopupClass : `${popupClass} w-fit min-w-[min(190px,calc(100vw-20px))]`}
            sideOffset={6}
            align="start"
            collisionPadding={10}
            onCloseAutoFocus={(event) => {
              if (skipAddFocus.current) event.preventDefault();
              skipAddFocus.current = false;
            }}
          >
            {newDeadline ? (
              <DeadlinePanel deadline={deadline} onSave={onDeadlineChange} onClose={() => setMenu((current) => current?.kind === "add" && current.deadline ? null : current)} />
            ) : addGroup ? (
              <GroupActions
                key={addGroup.id}
                assignedIds={assignedIds}
                onChange={(sticker, assigned) => onChange(addGroup, sticker, assigned)}
                group={addGroup.name}
                options={addGroup.options}
                focusFirst
                onClose={() => setMenu((current) => current?.kind === "add" && current.group === addGroup.id ? null : current)}
                onSettings={onSettings && addGroup.groupName ? (() => {
                  skipAddFocus.current = true;
                  setMenu(null);
                  onSettings(addGroup.groupName!, trigger.current);
                }) : undefined}
              />
            ) : (
              <div>
                <p className="px-3 pt-1 pb-2 font-semibold">Прикрепить стикер</p>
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
                      if (assigned) skipAddFocus.current = true;
                      setMenu(assigned ? { kind: "attached", stickerId: assigned.id } : { kind: "add", group: group.id });
                    }}>
                      <span className="shrink-0 text-slate-500 group-hover/sticker-row:text-white">
                        {GroupIcon === Tag && icon ? <StickerIcon name={icon} className="size-4" /> : <GroupIcon aria-hidden className="size-4" />}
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
    </div>
  );
}
