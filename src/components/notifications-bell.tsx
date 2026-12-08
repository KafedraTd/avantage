"use client";

import * as Popover from "@radix-ui/react-popover";
import { Bell, CheckCheck, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type NotificationItem = {
  id: string;
  actor_id: string | null;
  actor_name: string;
  kind: string;
  title: string;
  body: string;
  href: string;
  read_at: string | null;
  created_at: string;
};

export function NotificationsBell({ collapsed = false }: { collapsed?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const load = useCallback(async () => {
    const response = await fetch("/api/notifications", { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return;
    const data = await response.json() as { notifications?: NotificationItem[]; unreadCount?: number };
    setItems(data.notifications ?? []);
    setUnreadCount(data.unreadCount ?? 0);
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => void load(), 100);
    const interval = window.setInterval(() => void load(), 20_000);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  async function markRead(id: string) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, read_at: item.read_at ?? new Date().toISOString() } : item));
    setUnreadCount((count) => Math.max(0, count - 1));
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => undefined);
  }

  async function markAllRead() {
    const now = new Date().toISOString();
    setItems((current) => current.map((item) => ({ ...item, read_at: item.read_at ?? now })));
    setUnreadCount(0);
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    }).catch(() => undefined);
  }

  async function clearRead() {
    setItems((current) => current.filter((item) => !item.read_at));
    await fetch("/api/notifications", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    }).catch(() => undefined);
  }

  return (
    <Popover.Root open={open} onOpenChange={(next) => { setOpen(next); if (next) void load(); }}>
      <Popover.Trigger asChild>
        <button
          type="button"
          data-testid="notifications-bell"
          aria-label={unreadCount > 0 ? `Уведомления (${unreadCount} непрочитанных)` : "Уведомления"}
          title={collapsed ? "Уведомления" : undefined}
          className={cn(
            "relative flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950",
            open && "bg-blue-50 text-blue-700",
            collapsed && "justify-center px-2",
          )}
        >
          <span className="relative shrink-0">
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 grid min-w-4 h-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </span>
          {!collapsed && <span className="truncate">Уведомления</span>}
          {!collapsed && unreadCount > 0 && (
            <span className="ml-auto rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="right" align="start" sideOffset={8} collisionPadding={12} className="z-50 w-80 max-w-[calc(100vw-24px)] rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2.5">
            <span className="text-sm font-semibold text-slate-900">Уведомления</span>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button type="button" onClick={() => void markAllRead()} title="Прочитать все" className="flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs text-blue-700 hover:bg-blue-50">
                  <CheckCheck className="size-3.5" /> Прочитать все
                </button>
              )}
              {items.some((item) => item.read_at) && (
                <button type="button" onClick={() => void clearRead()} title="Очистить прочитанные" className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-400">Уведомлений пока нет</p>
            ) : items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (!item.read_at) void markRead(item.id);
                  setOpen(false);
                  if (item.href) router.push(item.href);
                }}
                className={cn("flex w-full cursor-pointer items-start gap-2.5 px-3 py-2.5 text-left transition hover:bg-slate-50", !item.read_at && "bg-blue-50/50")}
              >
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", item.read_at ? "bg-transparent" : "bg-blue-600")} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-800">{item.title}</p>
                  {item.body ? <p className="mt-0.5 truncate text-xs text-slate-500">{item.body}</p> : null}
                  <p className="mt-1 text-[10px] text-slate-400">
                    {item.actor_name ? `${item.actor_name} · ` : ""}
                    {new Date(item.created_at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
