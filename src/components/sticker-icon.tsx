import { BookOpen, Briefcase, Bug, Check, Clock, Flag, Flame, Globe, GraduationCap, Monitor, Palette, Smartphone, Star, Tag, Users, Zap, type LucideIcon } from "lucide-react";
import type { StickerIconName } from "@/lib/sticker-icons";

export const stickerIconOptions: Record<StickerIconName, [string, LucideIcon]> = {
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
};

export function StickerIcon({ name, className = "size-3 shrink-0" }: { name: string | null; className?: string }) {
  if (!name || !Object.hasOwn(stickerIconOptions, name)) return null;
  const [, Icon] = stickerIconOptions[name as StickerIconName];
  return <Icon aria-hidden data-sticker-icon={name} className={className} />;
}
