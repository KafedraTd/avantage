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
import { BarChart3 } from "lucide-react";
import { useState, type ComponentType, type SVGProps } from "react";
import { alphaColor, tintOnWhite } from "@/lib/color";
import { stickerIconNames, type StickerIconName } from "@/lib/sticker-icons";
import type { Sticker } from "@/lib/types";

type FilledIcon = ComponentType<SVGProps<SVGSVGElement>>;
function materialIcon(path: string): FilledIcon {
  return function MaterialIcon(props) {
    return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}><path d={path} /></svg>;
  };
}
const LocationIcon = materialIcon("M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z");
const CustomerIcon = materialIcon("M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z");
const CarIcon = materialIcon("M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z");
const TrainIcon = materialIcon("M4 15.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h12v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V5c0-3.5-3.58-4-8-4s-8 .5-8 4v10.5zm8 1.5c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm6-7H6V5h12v5z");
const ShipIcon = materialIcon("M20 21c-1.39 0-2.78-.47-4-1.32-2.44 1.71-5.56 1.71-8 0C6.78 20.53 5.39 21 4 21H2v2h2c1.38 0 2.74-.35 4-.99 2.52 1.29 5.48 1.29 8 0 1.26.65 2.62.99 4 .99h2v-2h-2zM3.95 19H4c1.6 0 3.02-.88 4-2 .98 1.12 2.4 2 4 2s3.02-.88 4-2c.98 1.12 2.4 2 4 2h.05l1.89-6.68c.08-.26.06-.54-.06-.78s-.34-.42-.6-.5L20 10.62V6c0-1.1-.9-2-2-2h-3V1H9v3H6c-1.1 0-2 .9-2 2v4.62l-1.29.42c-.26.08-.48.26-.6.5s-.15.52-.06.78L3.95 19zM6 6h12v3.97L12 8 6 9.97V6z");
const PlaneIcon = materialIcon("M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z");
const BikeIcon = materialIcon("M15.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM5 12c-2.8 0-5 2.2-5 5s2.2 5 5 5 5-2.2 5-5-2.2-5-5-5zm0 8.5c-1.9 0-3.5-1.6-3.5-3.5s1.6-3.5 3.5-3.5 3.5 1.6 3.5 3.5-1.6 3.5-3.5 3.5zm5.8-10l2.4-2.4.8.8c1.3 1.3 3 2.1 5.1 2.1V9c-1.5 0-2.7-.6-3.6-1.5l-1.9-1.9c-.5-.4-1-.6-1.6-.6s-1.1.2-1.4.6L7.8 8.4c-.4.4-.6.9-.6 1.4 0 .6.2 1.1.6 1.4L11 14v5h2v-6.2l-2.2-2.3zM19 12c-2.8 0-5 2.2-5 5s2.2 5 5 5 5-2.2 5-5-2.2-5-5-5zm0 8.5c-1.9 0-3.5-1.6-3.5-3.5s1.6-3.5 3.5-3.5 3.5 1.6 3.5 3.5-1.6 3.5-3.5 3.5z");
const PackageIcon = materialIcon("M20 8h-3V4H3c-1.1 0-2 .9-2 2v11h2c0 1.66 1.34 3 3 3s3-1.34 3-3h6c0 1.66 1.34 3 3 3s3-1.34 3-3h2v-5l-3-4zM6 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm13.5-9l1.96 2.5H17V9.5h2.5zm-1.5 9c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z");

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
  location: ["Локация", LocationIcon],
  customer: ["Заказчик", CustomerIcon],
  car: ["Автомобиль", CarIcon],
  train: ["Ж/д транспорт", TrainIcon],
  ship: ["Водный транспорт", ShipIcon],
  plane: ["Авиатранспорт", PlaneIcon],
  bike: ["Велотранспорт", BikeIcon],
  package: ["Груз", PackageIcon],
  chart: ["График", BarChart3],
};

export function StickerIcon({ name, className = "size-3 shrink-0" }: { name: string | null; className?: string }) {
  if (!name || !Object.hasOwn(stickerIconOptions, name)) return null;
  const [, Icon] = stickerIconOptions[name as StickerIconName];
  return <Icon aria-hidden data-sticker-icon={name} className={className} />;
}


export function stickerTone(color: string) {
  const foreground = /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#7b869e";
  // opaque pastel (tint composited over white) so the chip stays legible on any task color
  return {
    backgroundColor: tintOnWhite(foreground, 0.16),
    borderColor: alphaColor(foreground, 0.45),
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
