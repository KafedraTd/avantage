"use client";

import { Bell, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatDeadline } from "@/lib/deadlines";

type Reminder = {
  id: string;
  projectId: string;
  title: string;
  remindAt: string;
  reminderRevision: number;
  dueDate: string;
  dueStartDate: string | null;
  dueTime: string | null;
  dueStartTime: string | null;
};

export function DeadlineReminders() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [dismissing, setDismissing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const requestId = useRef(0);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const id = ++requestId.current;
    try {
      const response = await fetch("/api/deadline-reminders", { cache: "no-store", signal });
      if (!response.ok) return;
      const data = await response.json() as { reminders: Reminder[] };
      if (!signal?.aborted && id === requestId.current) setReminders(data.reminders);
    } catch {
      // Retry on the next poll or when the tab regains focus.
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    function poll() {
      if (document.visibilityState === "visible") void refresh(controller.signal);
    }
    poll();
    const timer = window.setInterval(poll, 30_000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [refresh]);

  async function dismiss(reminder: Reminder) {
    setDismissing(reminder.id);
    setError("");
    try {
      const response = await fetch("/api/deadline-reminders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId: reminder.id, remindAt: reminder.remindAt, reminderRevision: reminder.reminderRevision }),
      });
      if (!response.ok) throw new Error();
      setReminders((current) => current.filter((item) => item.id !== reminder.id || item.reminderRevision !== reminder.reminderRevision));
      void refresh();
    } catch {
      setError("Не удалось закрыть напоминание");
    } finally {
      setDismissing(null);
    }
  }

  return (
    <div className="fixed right-3 bottom-3 z-40 w-[22rem] max-w-[calc(100vw-1.5rem)]">
      <p role="status" className="sr-only">{reminders.length > 0 && `Напоминания о дедлайне: ${reminders.length}`}</p>
      {reminders.length > 0 && (
        <section aria-label="Напоминания о дедлайне" className="max-h-[35vh] overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
          {error && <p role="alert" className="mb-2 text-xs text-red-700">{error}</p>}
          <ul className="divide-y divide-slate-100">
            {reminders.map((reminder) => (
              <li key={reminder.id} className="flex items-center gap-2 py-2">
                <Bell aria-hidden className="size-4 shrink-0 text-blue-700" />
                <a href={`/projects/${reminder.projectId}?task=${reminder.id}`} className="min-w-0 flex-1 cursor-pointer hover:underline">
                  <p className="truncate text-sm font-semibold">{reminder.title}</p>
                  <p className="text-xs text-slate-600">{formatDeadline({ start: reminder.dueStartDate?.slice(0, 10) ?? null, end: reminder.dueDate.slice(0, 10), startTime: reminder.dueStartTime, endTime: reminder.dueTime })}</p>
                </a>
                <button type="button" aria-label={`Закрыть напоминание «${reminder.title}»`} disabled={dismissing !== null} className="grid size-7 shrink-0 cursor-pointer place-items-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-50" onClick={() => void dismiss(reminder)}><X aria-hidden className="size-4" /></button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
