"use client";

import { ArrowLeft, Loader2, Send, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AssigneeAvatar } from "@/components/task-sticker-controls";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Profile, TaskComment } from "@/lib/types";
import { cn } from "@/lib/utils";

type ChatPanelProps = {
  open: boolean;
  endpoint: string | null;
  title: string;
  subtitle?: string;
  emptyText: string;
  profilesById: Map<string, Profile>;
  currentUserId?: string;
  realtimeTick?: number;
  localProjectId?: string;
  onClose: () => void;
  onBack?: () => void;
};

async function apiJson<T>(response: Response, fallback: string): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? fallback);
  return data as T;
}

export function ChatPanel({ open, onBack, endpoint, title, subtitle, emptyText, profilesById, currentUserId, realtimeTick = 0, localProjectId, onClose }: ChatPanelProps) {
  const [messages, setMessages] = useState<TaskComment[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const [eventTick, setEventTick] = useState(0);

  useEffect(() => {
    const projectId = endpoint?.match(/^\/api\/projects\/([^/]+)\/chat$/)?.[1];
    if (!open || !projectId || projectId === localProjectId) return;
    const timer = window.setInterval(() => setEventTick((current) => current + 1), 5000);
    return () => window.clearInterval(timer);
  }, [open, endpoint, localProjectId]);

  useEffect(() => {
    if (!open || !endpoint) return;
    let active = true;
    fetch(endpoint, { cache: "no-store" })
      .then(async (response) => apiJson<{ comments: TaskComment[] }>(response, "Не удалось загрузить чат"))
      .then((data) => { if (active) setMessages(data.comments); })
      .catch((problem) => { if (active) setError(problem instanceof Error ? problem.message : "Не удалось загрузить чат"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, endpoint, realtimeTick, eventTick]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, open]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!endpoint || !text.trim() || sending) return;
    const content = text.trim();
    setText("");
    setSending(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content }) });
      const data = await apiJson<{ comment: TaskComment }>(response, "Не удалось отправить сообщение");
      setMessages((current) => [...current, data.comment]);
    } catch (problem) {
      setText(content);
      setError(problem instanceof Error ? problem.message : "Не удалось отправить сообщение");
    } finally {
      setSending(false);
    }
  }

  return (
    <aside className={cn("fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl transition-transform duration-200", open ? "visible translate-x-0" : "invisible translate-x-full")} aria-hidden={!open}>
      <div className="border-b border-slate-200 p-4">
        <div className="flex items-start gap-3">
          {onBack && <button type="button" aria-label="К списку всех чатов" title="К списку всех чатов" onClick={onBack} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><ArrowLeft className="size-5" /></button>}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate-500">{subtitle}</p>
            <h2 className="truncate text-lg font-semibold">{title}</h2>
          </div>
          <button type="button" aria-label="Закрыть чат" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><X className="size-5" /></button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto bg-slate-50 p-4">
        {loading && messages.length === 0 ? <div className="flex justify-center py-8 text-slate-500"><Loader2 className="mr-2 size-5 animate-spin" />Загружаем сообщения...</div> : null}
        {!loading && messages.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">{emptyText}</p> : null}
        <div className="space-y-3">
          {messages.map((message) => {
            const profile = profilesById.get(message.user_id);
            const own = message.user_id === currentUserId;
            return <div key={message.id} className={cn("flex gap-2", own && "flex-row-reverse")}>
              <AssigneeAvatar userId={message.user_id} profile={profile} className="mt-1 size-7 text-[10px]" />
              <div className={cn("max-w-[78%] rounded-2xl px-3 py-2 shadow-sm", own ? "rounded-tr-sm bg-blue-600 text-white" : "rounded-tl-sm bg-white text-slate-900")}>
                <div className={cn("mb-1 flex items-center gap-2 text-[11px]", own ? "text-blue-100" : "text-slate-500")}>
                  <span className="font-medium">{profile?.full_name || profile?.email || "Участник"}</span>
                  <span>{new Date(message.created_at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm leading-5">{message.content}</p>
              </div>
            </div>;
          })}
        </div>
        <div ref={bottomRef} />
      </div>
      <form onSubmit={send} className="border-t border-slate-200 p-4">
        {error && <p role="alert" className="mb-2 rounded bg-red-50 px-2 py-1 text-xs text-red-700">{error}</p>}
        <div className="flex items-end gap-2">
          <Textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="Написать сообщение..." className="max-h-32 min-h-11 flex-1 resize-y" onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }} />
          <Button type="submit" size="icon" aria-label="Отправить сообщение" disabled={sending || !text.trim()}>{sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}</Button>
        </div>
      </form>
    </aside>
  );
}
