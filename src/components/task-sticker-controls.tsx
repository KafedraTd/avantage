"use client";

import * as Popover from "@radix-ui/react-popover";
import { ArrowLeft, Check, ChevronRight, PinOff, Plus, Settings, Tag } from "lucide-react";
import { useState } from "react";
import { StickerIcon } from "@/components/sticker-icon";
import type { Sticker } from "@/lib/types";

type StickerActions = {
  assignedIds: string[];
  onChange: (sticker: Sticker, assigned: boolean) => Promise<void>;
  onSettings?: (sticker: Sticker) => void;
};

const popupClass = "z-40 max-h-(--radix-popover-content-available-height) max-w-[calc(100vw-1.25rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white py-2 text-sm text-slate-900 shadow-lg";
const rowClass = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50";

function StateLabel({ sticker }: { sticker: Sticker }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-slate-800" style={{ backgroundColor: sticker.color }}>
      <StickerIcon name={sticker.icon} />
      <span className="truncate">{sticker.name}</span>
    </span>
  );
}

function GroupActions({ options, current, assignedIds, onChange, onSettings, onClose, onBack }: StickerActions & {
  options: Sticker[];
  current?: Sticker;
  onClose: () => void;
  onBack?: () => void;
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
    <div className="space-y-1 px-2" aria-busy={pending}>
      <div className="flex items-center gap-2 px-2 pb-1 text-xs font-semibold text-slate-500">
        {onBack && <button type="button" autoFocus title="К списку групп" aria-label="К списку групп" disabled={pending} onClick={onBack} className="rounded p-0.5 hover:bg-slate-100"><ArrowLeft className="size-4" /></button>}
        <span className="min-w-0 flex-1 wrap-break-word">{options[0].group_name}</span>
        {current && onSettings && <button type="button" title="Настройки стикера" aria-label="Настройки стикера" disabled={pending} onClick={() => { onClose(); onSettings(current); }} className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700"><Settings aria-hidden className="size-4" /></button>}
        {current && <button type="button" title="Открепить стикер" aria-label="Открепить стикер" disabled={pending} onClick={() => void change(current, false)} className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-red-600"><PinOff aria-hidden className="size-4" /></button>}
      </div>
      {options.map((sticker) => (
        <button key={sticker.id} type="button" className={rowClass} aria-pressed={assignedIds.includes(sticker.id)} disabled={pending} onClick={() => void change(sticker, true)}>
          <StateLabel sticker={sticker} />
          {assignedIds.includes(sticker.id) && <Check aria-hidden className="ml-auto size-4 shrink-0 text-blue-600" />}
        </button>
      ))}
      {error && <p role="alert" className="px-2 py-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

function AttachedSticker({ sticker, options, ...actions }: StickerActions & { sticker: Sticker; options: Sticker[] }) {
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger type="button" title={`${sticker.group_name}: ${sticker.name}`} aria-label={`Стикер «${sticker.name}»`} className="inline-flex max-w-full rounded-full leading-none hover:ring-1 hover:ring-slate-400 focus-visible:outline-2 focus-visible:outline-blue-500">
        <StateLabel sticker={sticker} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content aria-label={`Стикеры «${sticker.group_name}»`} className={`${popupClass} w-[280px]`} sideOffset={6} align="start" collisionPadding={10}>
          <GroupActions {...actions} options={options} current={sticker} onClose={() => setOpen(false)} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function TaskStickerControls({ groups, attached, ...actions }: StickerActions & {
  groups: Map<string, Sticker[]>;
  attached: Sticker[];
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ group: string; back?: boolean } | null>(null);
  const options = view && !view.back ? groups.get(view.group) : undefined;

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) setView(null);
  }

  return (
    <div className="contents" onClick={(event) => event.stopPropagation()}>
      {attached.map((sticker) => (
        <AttachedSticker key={sticker.id} sticker={sticker} options={groups.get(sticker.group_name) ?? [sticker]} {...actions} />
      ))}
      <Popover.Root open={open} onOpenChange={changeOpen}>
        <Popover.Trigger
          type="button"
          aria-label="Добавить стикер"
          title="Добавить стикер"
          className="inline-grid size-5 shrink-0 place-items-center rounded-full border border-dashed border-slate-400 bg-white/70 text-slate-600 transition-opacity hover:border-blue-500 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-500 data-[state=open]:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100"
        >
          <Plus aria-hidden className="size-3.5" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content data-testid="stickers-menu" aria-label={options ? `Стикеры «${view?.group}»` : "Группы стикеров"} className={`${popupClass} ${options ? "w-[280px]" : "w-max min-w-[190px]"}`} sideOffset={6} align="start" collisionPadding={10}>
            {options && view ? (
              <GroupActions
                key={view.group}
                {...actions}
                options={options}
                current={attached.find((sticker) => sticker.group_name === view.group)}
                onClose={() => changeOpen(false)}
                onBack={() => setView({ group: view.group, back: true })}
              />
            ) : (
              <div className="space-y-1 px-2">
                <p className="px-2 pb-1 text-xs font-semibold text-slate-500">Группы стикеров</p>
                {Array.from(groups.keys(), (name) => {
                  const current = attached.find((sticker) => sticker.group_name === name);
                  return (
                    <button key={name} type="button" autoFocus={view?.back && view.group === name} className={rowClass} onClick={() => setView({ group: name })}>
                      <Tag aria-hidden className="size-4 shrink-0 text-slate-400" />
                      <span className="min-w-0 wrap-break-word">{name}</span>
                      {current && <Check aria-hidden className="ml-auto size-4 shrink-0 text-blue-600" />}
                      <ChevronRight aria-hidden className={`${current ? "" : "ml-auto"} size-4 shrink-0 text-slate-400`} />
                    </button>
                  );
                })}
                {groups.size === 0 && <p className="px-2 py-1.5 text-xs text-slate-500">На доске пока нет стикеров.</p>}
              </div>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
