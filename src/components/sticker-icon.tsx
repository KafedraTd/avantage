"use client";

import * as Popover from "@radix-ui/react-popover";
import { Bell, BookOpen, Bookmark, Briefcase, Bug, CalendarDays, Check, ChevronDown, ClipboardList, Clock, Code, FileText, Flag, Flame, Globe, GraduationCap, Heart, Hourglass, Image, ImageOff, Layers, LayoutGrid, Link, List, Mail, Megaphone, MessageSquare, Monitor, Palette, Paperclip, Rocket, Search, Settings, Smartphone, Star, Tag, Target, Timer, Trophy, Users, Wrench, Zap, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { stickerIconNames, type StickerIconName } from "@/lib/sticker-icons";
import type { Sticker } from "@/lib/types";

const stickerIconOptions: Record<StickerIconName, [string, LucideIcon]> = {
  tag: ["Бирка", Tag],
  star: ["Звезда", Star],
  flag: ["Флаг", Flag],
  check: ["Галочка", Check],
  clock: ["Часы", Clock],
  bolt: ["Молния", Zap],
  flame: ["Огонь", Flame],
  bug: ["Ошибка", Bug],
  monitor: ["Компьютер", Monitor],
  smartphone: ["Телефон", Smartphone],
  globe: ["Глобус", Globe],
  palette: ["Палитра", Palette],
  book: ["Книга", BookOpen],
  users: ["Команда", Users],
  briefcase: ["Портфель", Briefcase],
  graduation: ["Обучение", GraduationCap],
  code: ["Код", Code],
  layers: ["Слои", Layers],
  layout: ["Макет", LayoutGrid],
  list: ["Список", List],
  clipboard: ["План", ClipboardList],
  calendar: ["Календарь", CalendarDays],
  timer: ["Таймер", Timer],
  hourglass: ["Песочные часы", Hourglass],
  target: ["Цель", Target],
  trophy: ["Кубок", Trophy],
  heart: ["Сердце", Heart],
  bookmark: ["Закладка", Bookmark],
  bell: ["Уведомление", Bell],
  message: ["Сообщение", MessageSquare],
  mail: ["Письмо", Mail],
  megaphone: ["Мегафон", Megaphone],
  link: ["Ссылка", Link],
  paperclip: ["Вложение", Paperclip],
  file: ["Документ", FileText],
  image: ["Изображение", Image],
  search: ["Поиск", Search],
  settings: ["Шестерёнка", Settings],
  wrench: ["Инструмент", Wrench],
  rocket: ["Ракета", Rocket],
};

export function StickerIcon({ name, className = "size-3 shrink-0" }: { name: string | null; className?: string }) {
  if (!name || !Object.hasOwn(stickerIconOptions, name)) return null;
  const [, Icon] = stickerIconOptions[name as StickerIconName];
  return <Icon aria-hidden data-sticker-icon={name} className={className} />;
}


const tailwindTonePairs: [string, string, string][] = [
  ["#e2e8f0", "#94a3b8", "#334155"],
  ["#fecaca", "#f87171", "#b91c1c"],
  ["#fbcfe8", "#f472b6", "#be185d"],
  ["#fde68a", "#fbbf24", "#b45309"],
  ["#bbf7d0", "#4ade80", "#15803d"],
  ["#99f6e4", "#2dd4bf", "#0f766e"],
  ["#bfdbfe", "#60a5fa", "#1d4ed8"],
  ["#dbeafe", "#60a5fa", "#1d4ed8"],
  ["#e0f2fe", "#38bdf8", "#0369a1"],
  ["#e9d5ff", "#c084fc", "#7e22ce"],
];

export function stickerTone(color: string) {
  const pair = tailwindTonePairs.find(([source, background]) => source.toLowerCase() === color.toLowerCase() || background.toLowerCase() === color.toLowerCase());
  const [, background = "#60a5fa", foreground = "#1d4ed8"] = pair ?? [];
  return {
    backgroundColor: background,
    color: foreground,
    "--sticker-outline": foreground,
  } as React.CSSProperties;
}

export function StickerChip({ sticker }: { sticker: Pick<Sticker, "name" | "icon" | "color"> }) {
  return (
    <span className={`sticker-chip inline-flex h-6 min-w-0 max-w-full items-center gap-1 rounded-lg border border-transparent pr-2 text-xs font-medium leading-4 ${sticker.icon ? "pl-0.5" : "pl-2"}`} style={stickerTone(sticker.color)}>
      {sticker.icon && <span className="shrink-0 p-0.5"><StickerIcon name={sticker.icon} className="size-4" /></span>}
      <span className="max-w-[148px] truncate">{sticker.name}</span>
    </span>
  );
}

export function StickerIconPicker({ icon, onChange }: { icon: string | null; onChange: (icon: string | null) => void }) {
  const [open, setOpen] = useState(false);

  function choose(value: string | null) {
    onChange(value);
    setOpen(false);
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger id="sticker-icon" type="button" aria-label="Выбрать иконку" className="flex h-8 w-fit items-center gap-2 rounded-lg border border-slate-200 px-3 text-slate-600 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-500">
        {icon ? <StickerIcon name={icon} className="size-4" /> : <ImageOff aria-hidden className="size-4" />}
        <ChevronDown aria-hidden className="size-3.5" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content aria-label="Иконки стикера" align="start" sideOffset={4} collisionPadding={12} className="z-60 w-72 max-w-[calc(100vw-24px)] max-h-(--radix-popover-content-available-height) overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <button type="button" aria-pressed={!icon} className="mb-1 block w-full rounded-md px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100" onClick={() => choose(null)}>Оставить без иконки</button>
          <div className="grid grid-cols-8 gap-1">
            {stickerIconNames.map((name) => (
              <button key={name} type="button" aria-pressed={icon === name} aria-label={stickerIconOptions[name][0]} title={stickerIconOptions[name][0]} className="grid aspect-square min-w-0 place-items-center rounded-md text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 aria-pressed:bg-blue-100 aria-pressed:text-blue-700" onClick={() => choose(name)}>
                <StickerIcon name={name} className="size-4" />
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
