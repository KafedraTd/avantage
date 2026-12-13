import type { Task } from "@/lib/types";

export type Deadline = { start: string | null; end: string | null };
export type DeadlineValue = Deadline & {
  startTime?: string | null;
  endTime?: string | null;
  timeZone?: string | null;
  reminderMinutes?: number | null;
};
export type DateRange = { start: string; end: string };

export const timedReminderChoices = [
  [15, "15 минут"], [30, "30 минут"], [60, "1 час"], [90, "1 час 30 минут"],
  [120, "2 часа"], [180, "3 часа"], [240, "4 часа"], [300, "5 часов"],
  [360, "6 часов"], [420, "7 часов"], [480, "8 часов"],
] as const;
export const dailyReminderChoices = [[1440, "1 день"], [2880, "2 дня"], [4320, "3 дня"]] as const;
export const reminderChoices = [...timedReminderChoices, ...dailyReminderChoices] as const;
export const defaultReminderMinutes = 1440;

export function currentTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

export function taskDeadline(task: Task): DeadlineValue {
  return { start: task.due_start_date, end: task.due_date, startTime: task.due_start_time, endTime: task.due_time, timeZone: task.due_time_zone, reminderMinutes: task.reminder_minutes };
}

export function isDeadlineGroupName(name: string) {
  const normalized = name.trim().toLocaleLowerCase("ru-RU");
  return normalized === "дедлайн" || normalized === "дэдлайн";
}

export function parseDateInput(value: string) {
  const parts = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value.trim());
  if (!parts || parts[3] === "0000") return null;
  const iso = `${parts[3]}-${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && iso === date.toISOString().slice(0, 10) ? iso : null;
}

export function formatCalendarDate(iso: string, short = false) {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${short ? year.slice(-2) : year}`;
}

export function formatDeadline({ start, end, startTime, endTime }: DeadlineValue, short = false) {
  if (!end) return "Без дедлайна";
  const due = `${formatCalendarDate(end, short)}${endTime ? ` ${endTime}` : ""}`;
  return start && (start !== end || startTime !== endTime) ? `${formatCalendarDate(start, short)}${startTime ? ` ${startTime}` : ""} — ${due}` : due;
}

export function deadlineOverlaps({ start, end }: Deadline, range: DateRange) {
  return Boolean(end && end >= range.start && (start ?? end) <= range.end);
}
