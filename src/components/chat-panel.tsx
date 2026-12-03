"use client";
/* eslint-disable @next/next/no-img-element -- chat attachments are local data URLs */

import { ArrowLeft, Bold, File as FileIcon, Italic, Loader2, Link2, List, Paperclip, Search, Send, Smile, Bell, Star, Strikethrough, Underline, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AssigneeAvatar } from "@/components/task-sticker-controls";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ChatAttachment, Profile, TaskComment } from "@/lib/types";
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
  target?: { kind: string; projectId?: string; taskId?: string };
};

async function apiJson<T>(response: Response, fallback: string): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? fallback);
  return data as T;
}


function renderInline(text: string, keyPrefix = ""): ReactNode[] {
  return text.split(/(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*\n]+\*\*|\*[^*\n]+\*|~~[^~\n]+~~|<u>[^\n]+?<\/u>)/g).map((part, index) => {
    const key = `${keyPrefix}${index}`;
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (link) return <a key={key} href={link[2]} target="_blank" rel="noreferrer" className="underline">{link[1]}</a>;
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={key}>{renderInline(part.slice(2, -2), `${key}-`)}</strong>;
    if (part.startsWith("*") && part.endsWith("*")) return <em key={key}>{renderInline(part.slice(1, -1), `${key}-`)}</em>;
    if (part.startsWith("~~") && part.endsWith("~~")) return <s key={key}>{renderInline(part.slice(2, -2), `${key}-`)}</s>;
    if (part.startsWith("<u>") && part.endsWith("</u>")) return <u key={key}>{renderInline(part.slice(3, -4), `${key}-`)}</u>;
    return part;
  });
}

function renderFormatted(content: string) {
  return content.split("\n").map((line, lineIndex, lines) => <span key={lineIndex}>
    {line.startsWith("- ") || line.startsWith("• ") ? <span className="flex gap-1"><span className="font-bold">•</span><span>{renderInline(line.slice(2))}</span></span> : renderInline(line)}
    {lineIndex < lines.length - 1 ? "\n" : ""}
  </span>);
}

export function ChatPanel({ open, onBack, endpoint, title, subtitle, emptyText, profilesById, currentUserId, realtimeTick = 0, localProjectId, target, onClose }: ChatPanelProps) {
  const [messages, setMessages] = useState<TaskComment[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filesOnly, setFilesOnly] = useState(false);
  const [subscribed, setSubscribed] = useState(true);
  const [favorite, setFavorite] = useState(false);
  const [formattingOpen, setFormattingOpen] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [eventTick, setEventTick] = useState(0);

  useEffect(() => {
    if (!open || !target) return;
    const key = target.kind === "company" ? "company" : target.kind === "personal" ? "personal" : target.kind === "project" ? `project:${target.projectId}` : `task:${target.taskId}`;
    fetch("/api/chats/mute", { cache: "no-store" }).then(async (response) => response.ok ? await response.json() : {}).then((data) => setSubscribed(!(data.chat_keys ?? []).includes(key))).catch(() => undefined);
  }, [open, target]);

  useEffect(() => {
    if (!open || !target) return;
    const key = target.kind === "company" ? "company" : target.kind === "personal" ? "personal" : target.kind === "project" ? `project:${target.projectId}` : `task:${target.taskId}`;
    fetch("/api/chats/favorites", { cache: "no-store" }).then(async (response) => response.ok ? await response.json() : {}).then((data) => setFavorite((data.favorites ?? []).some((item: { chat_key: string }) => item.chat_key === key))).catch(() => undefined);
  }, [open, target]);

  useEffect(() => {
    const projectId = endpoint?.match(/^\/api\/projects\/([^/]+)\/chat$/)?.[1];
    if (!open || !projectId || projectId === localProjectId) return;
    const timer = window.setInterval(() => setEventTick((current) => current + 1), 5000);
    return () => window.clearInterval(timer);
  }, [open, endpoint, localProjectId]);

  useEffect(() => {
    if (!open || !endpoint) return;
    let active = true;
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (filesOnly) params.set("files", "1");
    const query = params.toString();
    fetch(`${endpoint}${query ? `${endpoint.includes("?") ? "&" : "?"}${query}` : ""}`, { cache: "no-store" })
      .then(async (response) => apiJson<{ comments: TaskComment[] }>(response, "Не удалось загрузить чат"))
      .then((data) => { if (active) setMessages(data.comments); })
      .catch((problem) => { if (active) setError(problem instanceof Error ? problem.message : "Не удалось загрузить чат"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, endpoint, realtimeTick, eventTick, search, filesOnly]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, open]);

  useEffect(() => {
    const area = textRef.current;
    if (!area) return;
    area.style.height = "0px";
    area.style.height = `${area.value ? Math.min(160, Math.max(40, area.scrollHeight)) : 40}px`;
  }, [text, open, endpoint]);

  function insertAtCursor(value: string) {
    const area = textRef.current;
    if (!area) return setText((current) => current + value);
    const start = area.selectionStart ?? text.length;
    const end = area.selectionEnd ?? text.length;
    setText(text.slice(0, start) + value + text.slice(end));
    window.setTimeout(() => { area.focus(); area.selectionStart = area.selectionEnd = start + value.length; });
  }

  function wrapSelection(mark: string, closingMark = mark) {
    const area = textRef.current;
    if (!area) return;
    const start = area.selectionStart ?? 0;
    const end = area.selectionEnd ?? 0;
    const selected = text.slice(start, end) || "текст";
    const formatted = selected.split("\n").map((line) => line ? `${mark}${line}${closingMark}` : line).join("\n");
    const next = `${text.slice(0, start)}${formatted}${text.slice(end)}`;
    setText(next);
    window.setTimeout(() => { area.focus(); area.selectionStart = start; area.selectionEnd = start + formatted.length; });
  }

  function addLink() {
    const area = textRef.current;
    const start = area?.selectionStart ?? 0;
    const end = area?.selectionEnd ?? 0;
    const selected = text.slice(start, end) || "ссылка";
    const url = window.prompt("Ссылка URL", "https://");
    if (!url || !/^https?:\/\//.test(url)) return;
    insertAtCursor("");
    setText(`${text.slice(0, start)}[${selected}](${url})${text.slice(end)}`);
  }

  function makeList() {
    const area = textRef.current;
    const rawStart = area?.selectionStart ?? 0;
    const rawEnd = area?.selectionEnd ?? 0;
    if (rawStart === rawEnd) {
      const lineStart = rawStart === 0 ? 0 : text.lastIndexOf("\n", rawStart - 1) + 1;
      const nextLineBreak = text.indexOf("\n", rawStart);
      const lineEnd = nextLineBreak === -1 ? text.length : nextLineBreak;
      const line = text.slice(lineStart, lineEnd);
      if (!line.trim()) {
        setText(`${text.slice(0, rawStart)}• ${text.slice(rawStart)}`);
        window.setTimeout(() => { area?.focus(); if (area) area.selectionStart = area.selectionEnd = rawStart + 2; });
        return;
      }
      const formattedLine = line.startsWith("• ") ? line : line.startsWith("- ") ? `• ${line.slice(2)}` : `• ${line}`;
      setText(`${text.slice(0, lineStart)}${formattedLine}${text.slice(lineEnd)}`);
      return;
    }
    const start = rawStart === 0 ? 0 : text.lastIndexOf("\n", rawStart - 1) + 1;
    const endIndex = text.indexOf("\n", rawEnd);
    const end = endIndex === -1 ? text.length : endIndex;
    const selected = text.slice(start, end);
    const formatted = selected.split("\n").map((line) => line.startsWith("• ") ? line : line.startsWith("- ") ? `• ${line.slice(2)}` : `• ${line}`).join("\n");
    setText(`${text.slice(0, start)}${formatted}${text.slice(end)}`);
  }

  async function addFiles(files: Iterable<File>) {
    const selectedFiles = Array.from(files);
    if (selectedFiles.length > 5 - attachments.length) setError("Можно приложить не больше 5 файлов");
    const accepted = selectedFiles.slice(0, 5 - attachments.length);
    const oversized = accepted.filter((file) => file.size > 2_000_000);
    if (oversized.length) setError("Файл должен быть не больше 2 МБ");
    const readable = accepted.filter((file) => file.size <= 2_000_000);
    const loaded = await Promise.all(readable.map((file) => new Promise<ChatAttachment>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name.slice(0, 180), type: file.type || "application/octet-stream", size: file.size, dataUrl: String(reader.result) });
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    })));
    setAttachments((current) => [...current, ...loaded].slice(0, 5));
  }

  async function toggleFavorite() {
    if (!target) return setFavorite((value) => !value);
    const key = target.kind === "company" ? "company" : target.kind === "personal" ? "personal" : target.kind === "project" ? `project:${target.projectId}` : `task:${target.taskId}`;
    const body = { chatKey: key, scope: target.kind, projectId: target.projectId, taskId: target.taskId };
    const response = await fetch("/api/chats/favorites", { method: favorite ? "DELETE" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (response.ok) setFavorite(!favorite);
  }

  async function toggleSubscribed() {
    const next = !subscribed;
    setSubscribed(next);
    if (!target) return;
    const key = target.kind === "company" ? "company" : target.kind === "personal" ? "personal" : target.kind === "project" ? `project:${target.projectId}` : `task:${target.taskId}`;
    await fetch("/api/chats/mute", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatKey: key, muted: !next }) }).catch(() => undefined);
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!endpoint || (!text.trim() && !attachments.length) || sending) return;
    const content = text.trim();
    const sentAttachments = attachments;
    setText("");
    setAttachments([]);
    setSending(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content, attachments: sentAttachments }) });
      const data = await apiJson<{ comment: TaskComment }>(response, "Не удалось отправить сообщение");
      setMessages((current) => [...current, data.comment]);
    } catch (problem) {
      setText(content);
      setAttachments(sentAttachments);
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
          <button type="button" aria-label="Поиск по чату" title="Поиск" onClick={() => { setSearchOpen((v) => !v); if (searchOpen) setSearch(""); }} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><Search className="size-4" /></button>
          <button type="button" aria-label="Файлы чата" title="Файлы" onClick={() => setFilesOnly((v) => !v)} className={cn("rounded-lg p-2 text-slate-500 hover:bg-slate-100",filesOnly&&"bg-blue-50 text-blue-700")}><Paperclip className="size-4" /></button>
          <button type="button" aria-label="Избранное" title="Избранное" onClick={() => void toggleFavorite()} className={cn("rounded-lg p-2 text-slate-500 hover:bg-slate-100",favorite&&"text-yellow-500")}><Star className="size-4" fill={favorite?"currentColor":"none"} /></button>
          <button type="button" aria-label="Уведомления чата" title="Уведомления" onClick={() => void toggleSubscribed()} className={cn("rounded-lg p-2 text-slate-500 hover:bg-slate-100",!subscribed&&"text-slate-300")}><Bell className="size-4" fill={subscribed?"currentColor":"none"} /></button>
          <button type="button" aria-label="Закрыть чат" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><X className="size-5" /></button>
        </div>
      </div>
        {searchOpen && <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Поиск по сообщениям..." className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />}
      <div className="flex-1 overflow-y-auto bg-slate-50 p-4">
        {loading && messages.length === 0 ? <div className="flex justify-center py-8 text-slate-500"><Loader2 className="mr-2 size-5 animate-spin" />Загружаем сообщения...</div> : null}
        {!loading && messages.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">{emptyText}</p> : null}
        <div className="space-y-3">
          {messages.filter((message) => (!filesOnly || message.attachments?.length)).map((message) => {
            const profile = profilesById.get(message.user_id);
            const own = message.user_id === currentUserId;
            return <div key={message.id} className={cn("flex gap-2", own && "flex-row-reverse")}>
              <AssigneeAvatar userId={message.user_id} profile={profile} className="mt-1 size-7 text-[10px]" />
              <div className={cn("max-w-[78%] rounded-2xl px-3 py-2 shadow-sm", own ? "rounded-tr-sm bg-blue-600 text-white" : "rounded-tl-sm bg-white text-slate-900")}>
                <div className={cn("mb-1 flex items-center gap-2 text-[11px]", own ? "text-blue-100" : "text-slate-500")}>
                  <span className="font-medium">{profile?.full_name || profile?.email || "Участник"}</span>
                  <span>{new Date(message.created_at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                </div>
                {message.content && <p className="whitespace-pre-wrap text-sm leading-5">{renderFormatted(message.content)}</p>}
                {message.attachments?.map((file, index) => file.type.startsWith("image/") ? <a key={`${file.name}-${index}`} href={file.dataUrl} download={file.name} className="mt-2 block"><img src={file.dataUrl} alt={file.name} className="max-h-40 rounded-lg border border-white/30 object-contain" /></a> : <a key={`${file.name}-${index}`} href={file.dataUrl} download={file.name} className={cn("mt-2 flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs underline", own ? "bg-blue-500 text-white" : "bg-slate-100 text-slate-700")}><FileIcon className="size-4" />{file.name}</a>)}
              </div>
            </div>;
          })}
        </div>
        <div ref={bottomRef} />
      </div>
      <form onSubmit={send} className="border-t border-slate-200 p-4">
        {error && <p role="alert" className="mb-2 rounded bg-red-50 px-2 py-1 text-xs text-red-700">{error}</p>}
        {attachments.length > 0 && <div className="mb-2 flex flex-wrap gap-1">{attachments.map((file, index) => <span key={`${file.name}-${index}`} className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs"><FileIcon className="size-3" />{file.name}<button type="button" aria-label={`Удалить файл ${file.name}`} onClick={() => setAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X className="size-3" /></button></span>)}</div>}
        {formattingOpen && <div className="mb-2 flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
          <button type="button" aria-label="Жирный" title="Жирный" onClick={() => wrapSelection("**")} className="rounded p-1.5 hover:bg-white"><Bold className="size-4" /></button>
          <button type="button" aria-label="Курсив" title="Курсив" onClick={() => wrapSelection("*")} className="rounded p-1.5 hover:bg-white"><Italic className="size-4" /></button>
          <button type="button" aria-label="Зачёркнутый" title="Зачёркнутый" onClick={() => wrapSelection("~~")} className="rounded p-1.5 hover:bg-white"><Strikethrough className="size-4" /></button>
          <button type="button" aria-label="Подчёркнутый" title="Подчёркнутый" onClick={() => wrapSelection("<u>", "</u>")} className="rounded p-1.5 hover:bg-white"><Underline className="size-4" /></button>
          <button type="button" aria-label="Добавить ссылку" title="Добавить ссылку" onClick={addLink} className="rounded p-1.5 hover:bg-white"><Link2 className="size-4" /></button>
          <button type="button" aria-label="Маркированный список" title="Маркированный список" onClick={makeList} className="rounded p-1.5 hover:bg-white"><List className="size-4" /></button>
        </div>}
        <div className="flex items-end rounded-xl border border-slate-200 bg-white focus-within:ring-2 focus-within:ring-slate-300" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void addFiles(event.dataTransfer.files); }}>
          <button type="button" aria-label="Форматирование текста" title="Форматирование текста" onClick={() => setFormattingOpen((current) => !current)} className={cn("m-1 rounded p-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100", formattingOpen && "bg-blue-50 text-blue-700")}>Aa</button>
          <div className="relative">
            <button type="button" aria-label="Смайлики" title="Смайлики" onClick={() => setEmojiOpen((current) => !current)} className="m-1 rounded p-1.5 text-slate-500 hover:bg-slate-100"><Smile className="size-4" /></button>
            {emojiOpen && <div className="absolute bottom-9 left-0 z-10 grid w-48 grid-cols-6 gap-1 rounded-xl border bg-white p-2 shadow-lg">{["😀","😉","😂","😍","👍","🙏","🔥","🎉","✅","⭐","💡","❤️"].map((emoji) => <button key={emoji} type="button" className="rounded p-1 text-lg hover:bg-slate-100" onClick={() => { insertAtCursor(emoji); setEmojiOpen(false); }}>{emoji}</button>)}</div>}
          </div>
          <button type="button" aria-label="Приложить файл" title="Приложить файл" onClick={() => fileRef.current?.click()} className="m-1 rounded p-1.5 text-slate-500 hover:bg-slate-100"><Paperclip className="size-4" /></button>
          <Textarea ref={textRef} rows={1} value={text} onChange={(event) => setText(event.target.value)} placeholder="Написать сообщение или перетащите файл..." className="min-h-0 flex-1 resize-none no-scrollbar overflow-y-auto border-0 px-1 py-2 leading-5 focus-visible:ring-0" style={{ minHeight: 40 }} onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }} />
          <Button type="submit" size="icon" aria-label="Отправить сообщение" disabled={sending || (!text.trim() && !attachments.length)} className="m-1 size-8 shrink-0">{sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}</Button>
        </div>
        <input ref={fileRef} type="file" multiple className="hidden" onChange={(event) => { void addFiles(event.target.files ?? []); event.target.value = ""; }} />
      </form>
    </aside>
  );
}
