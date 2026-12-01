"use client";

import * as Popover from "@radix-ui/react-popover";
import { ChevronDown, ImageOff } from "lucide-react";
import {
  AcademicCapIcon,
  BellIcon,
  BookOpenIcon,
  BookmarkIcon,
  BriefcaseIcon,
  BugAntIcon,
  CalendarDaysIcon,
  ChatBubbleLeftRightIcon,
  CheckIcon,
  ClipboardDocumentListIcon,
  ClockIcon,
  CodeBracketIcon,
  Cog6ToothIcon,
  ComputerDesktopIcon,
  DevicePhoneMobileIcon,
  DocumentIcon,
  EnvelopeIcon,
  FireIcon,
  FlagIcon,
  GlobeAltIcon,
  HeartIcon,
  LinkIcon,
  ListBulletIcon,
  MagnifyingGlassIcon,
  MegaphoneIcon,
  PaperClipIcon,
  PhotoIcon,
  RectangleGroupIcon,
  RocketLaunchIcon,
  Square3Stack3DIcon,
  StarIcon,
  SwatchIcon,
  TagIcon,
  TrophyIcon,
  UsersIcon,
  ViewfinderCircleIcon,
  WrenchIcon,
  BoltIcon,
} from "@heroicons/react/24/solid";
import { BarChart3, Bike, Car, MapPin, Plane, Ship, TrainFront, UserRound, Package } from "lucide-react";
import { useState, type ComponentType, type SVGProps } from "react";
import { alphaColor } from "@/lib/color";
import { stickerIconNames, type StickerIconName } from "@/lib/sticker-icons";
import type { Sticker } from "@/lib/types";

type FilledIcon = ComponentType<SVGProps<SVGSVGElement>>;

const stickerIconOptions: Record<StickerIconName, [string, FilledIcon]> = {
  tag: ["Бирка", TagIcon],
  star: ["Звезда", StarIcon],
  flag: ["Флаг", FlagIcon],
  check: ["Галочка", CheckIcon],
  clock: ["Часы", ClockIcon],
  bolt: ["Молния", BoltIcon],
  flame: ["Огонь", FireIcon],
  bug: ["Ошибка", BugAntIcon],
  monitor: ["Компьютер", ComputerDesktopIcon],
  smartphone: ["Телефон", DevicePhoneMobileIcon],
  globe: ["Глобус", GlobeAltIcon],
  palette: ["Палитра", SwatchIcon],
  book: ["Книга", BookOpenIcon],
  users: ["Команда", UsersIcon],
  briefcase: ["Портфель", BriefcaseIcon],
  graduation: ["Обучение", AcademicCapIcon],
  code: ["Код", CodeBracketIcon],
  layers: ["Слои", Square3Stack3DIcon],
  layout: ["Макет", RectangleGroupIcon],
  list: ["Список", ListBulletIcon],
  clipboard: ["План", ClipboardDocumentListIcon],
  calendar: ["Календарь", CalendarDaysIcon],
  timer: ["Таймер", ClockIcon],
  hourglass: ["Песочные часы", ClockIcon],
  target: ["Цель", ViewfinderCircleIcon],
  trophy: ["Кубок", TrophyIcon],
  heart: ["Сердце", HeartIcon],
  bookmark: ["Закладка", BookmarkIcon],
  bell: ["Уведомление", BellIcon],
  message: ["Сообщение", ChatBubbleLeftRightIcon],
  mail: ["Письмо", EnvelopeIcon],
  megaphone: ["Мегафон", MegaphoneIcon],
  link: ["Ссылка", LinkIcon],
  paperclip: ["Вложение", PaperClipIcon],
  file: ["Документ", DocumentIcon],
  image: ["Изображение", PhotoIcon],
  search: ["Поиск", MagnifyingGlassIcon],
  settings: ["Шестерёнка", Cog6ToothIcon],
  wrench: ["Инструмент", WrenchIcon],
  rocket: ["Ракета", RocketLaunchIcon],
  location: ["Локация", MapPin],
  customer: ["Заказчик", UserRound],
  car: ["Автомобиль", Car],
  train: ["Ж/д транспорт", TrainFront],
  ship: ["Водный транспорт", Ship],
  plane: ["Авиатранспорт", Plane],
  bike: ["Велотранспорт", Bike],
  package: ["Груз", Package],
  chart: ["График", BarChart3],
};

export function StickerIcon({ name, className = "size-3 shrink-0" }: { name: string | null; className?: string }) {
  if (!name || !Object.hasOwn(stickerIconOptions, name)) return null;
  const [, Icon] = stickerIconOptions[name as StickerIconName];
  return <Icon aria-hidden data-sticker-icon={name} className={className} />;
}


export function stickerTone(color: string) {
  const foreground = /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#7b869e";
  return {
    backgroundColor: alphaColor(foreground, 0.12),
    color: foreground,
    "--sticker-outline": foreground,
  } as React.CSSProperties;
}

export function StickerChip({ sticker }: { sticker: Pick<Sticker, "name" | "icon" | "color"> }) {
  return (
    <span className={`sticker-chip inline-flex h-6 min-w-0 max-w-full items-center gap-1 rounded-lg border border-transparent pr-2 text-xs leading-4 ${sticker.icon ? "pl-0.5" : "pl-2"}`} style={stickerTone(sticker.color)}>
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
