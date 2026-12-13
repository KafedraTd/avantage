import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { z } from "zod";
import { dailyReminderChoices, reminderChoices, type DeadlineValue } from "@/lib/deadlines";

export const isoDate = z.iso.date().refine((value) => !value.startsWith("0000-"));
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);

export const timeZoneSchema = z.string().min(1).max(100).refine((value) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
});

export function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function dateInZone(now: Date, timeZone: string) {
  return formatInTimeZone(now, timeZone, "yyyy-MM-dd");
}

function zonedDate(date: string, time: string, timeZone: string) {
  const civil = `${date}T${time}`;
  const instant = fromZonedTime(`${civil}:00`, timeZone);
  return Number.isFinite(instant.getTime()) && formatInTimeZone(instant, timeZone, "yyyy-MM-dd'T'HH:mm") === civil ? instant : null;
}

export function deadlineWriteData({ start, end, startTime, endTime, timeZone, reminderMinutes }: DeadlineValue) {
  const offset = end ? reminderMinutes ?? null : null;
  let remindAt: Date | null = null;
  if (end && timeZone && offset) {
    if (offset >= 1440) {
      remindAt = zonedDate(shiftDate(end, -offset / 1440), endTime ?? "09:00", timeZone);
    } else {
      const due = zonedDate(end, endTime!, timeZone);
      if (due) remindAt = new Date(due.getTime() - offset * 60_000);
    }
  }
  return {
    dueDate: end ? new Date(`${end}T00:00:00.000Z`) : null,
    dueStartDate: start ? new Date(`${start}T00:00:00.000Z`) : null,
    dueTime: end ? endTime ?? null : null,
    dueStartTime: start ? startTime ?? null : null,
    dueTimeZone: end && (endTime || offset) ? timeZone ?? null : null,
    reminderMinutes: offset,
    remindAt,
  };
}

export const deadlineSchema = z.object({
  end: isoDate.nullable(),
  start: isoDate.nullable(),
  endTime: clock.nullish(),
  startTime: clock.nullish(),
  timeZone: timeZoneSchema.nullish(),
  reminderMinutes: z.number().int().nullish(),
}).refine((deadline) => {
  const { start, end, startTime, endTime, timeZone, reminderMinutes } = deadline;
  if (!end) return !start && !startTime && !endTime && reminderMinutes == null;
  if (start && start > end) return false;
  if (Boolean(startTime) !== Boolean(start && endTime)) return false;
  if (endTime) {
    if (!timeZone) return false;
    const endInstant = zonedDate(end, endTime, timeZone);
    if (!endInstant) return false;
    if (start && startTime) {
      const startInstant = zonedDate(start, startTime, timeZone);
      if (!startInstant || startInstant > endInstant) return false;
    }
  }
  if (reminderMinutes != null) {
    const choices = endTime ? reminderChoices : dailyReminderChoices;
    if (!timeZone || !choices.some(([offset]) => offset === reminderMinutes) || !deadlineWriteData(deadline).remindAt) return false;
  }
  return true;
}, { message: "Проверьте даты, время и интервал напоминания" });
