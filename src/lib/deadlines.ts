export type Deadline = { start: string | null; end: string | null };
export type DateRange = { start: string; end: string };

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

export function formatDeadline({ start, end }: Deadline, short = false) {
  if (!end) return "Без дедлайна";
  const due = formatCalendarDate(end, short);
  return start && start !== end ? `${formatCalendarDate(start, short)} — ${due}` : due;
}

export function deadlineOverlaps({ start, end }: Deadline, range: DateRange) {
  return Boolean(end && end >= range.start && (start ?? end) <= range.end);
}
