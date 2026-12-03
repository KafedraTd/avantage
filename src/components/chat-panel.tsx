"use client";
/* eslint-disable @next/next/no-img-element -- chat attachments are local data URLs */

import { ArrowLeft, Bold, File as FileIcon, Italic, Loader2, Link2, List, Paperclip, Search, Send, Smile, Bell, Star, Strikethrough, Underline, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AssigneeAvatar } from "@/components/task-sticker-controls";
import { Button } from "@/components/ui/button";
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

function serializeNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof HTMLElement)) return "";
  const children = Array.from(node.childNodes).map(serializeNode).join("");
  const tag = node.tagName.toLowerCase();
  if (tag === "br") return "\n";
  const inline = (mark: string, closing = mark) => children.split("\n").map((line) => line ? line.startsWith("• ") ? `• ${mark}${line.slice(2)}${closing}` : `${mark}${line}${closing}` : line).join("\n");
  if (tag === "strong" || tag === "b") return inline("**");
  if (tag === "em" || tag === "i") return inline("*");
  if (tag === "s" || tag === "strike" || tag === "del") return inline("~~");
  if (tag === "u") return inline("<u>", "</u>");
  if (tag === "a") return `[${children}](${node.getAttribute("href") ?? ""})`;
  if (tag === "li") return `• ${children}\n`;
  if (tag === "div" || tag === "p") return children === "\n" ? "\n" : `${children}\n`;
  return children;
}

function serializeEditor(root: HTMLElement) {
  const nodes = Array.from(root.childNodes);
  return nodes.map((node, index) => {
    const next = nodes[index + 1];
    const blockFollows = next instanceof HTMLElement && ["DIV", "P", "UL", "OL"].includes(next.tagName) && !(node instanceof HTMLElement && ["DIV", "P", "UL", "OL", "BR"].includes(node.tagName));
    return serializeNode(node) + (blockFollows ? "\n" : "");
  }).join("").replace(/\n+$/g, "");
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
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkText, setLinkText] = useState("");
  const [linkUrl, setLinkUrl] = useState("https://");
  const linkRange = useRef<Range | null>(null);
  const textRef = useRef<HTMLDivElement>(null);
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

  function syncEditor() {
    if (textRef.current) setText(serializeEditor(textRef.current));
  }

  function format(command: string) {
    textRef.current?.focus();
    document.execCommand(command);
    syncEditor();
  }

  function insertAtCursor(value: string) {
    textRef.current?.focus();
    document.execCommand("insertText", false, value);
    syncEditor();
  }

  function openLinkDialog() {
    const selection = window.getSelection();
    const selected = selection?.toString() ?? "";
    if (selection?.rangeCount) linkRange.current = selection.getRangeAt(0).cloneRange();
    setLinkText(selected || "ссылка");
    setLinkUrl("https://");
    setLinkOpen(true);
  }

  function addLink() {
    const url = linkUrl.trim();
    if (!/^https?:\/\//.test(url)) return;
    const selection = window.getSelection();
    if (linkRange.current && selection) {
      selection.removeAllRanges();
      selection.addRange(linkRange.current);
    }
    textRef.current?.focus();
    const label = linkText.trim() || url;
    const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    document.execCommand("insertHTML", false, `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`);
    setLinkOpen(false);
    syncEditor();
  }

  function makeList() {
    format("insertUnorderedList");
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
    if (textRef.current) textRef.current.innerHTML = "";
    setAttachments([]);
    setSending(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content, attachments: sentAttachments }) });
      const data = await apiJson<{ comment: TaskComment }>(response, "Не удалось отправить сообщение");
      setMessages((current) => [...current, data.comment]);
    } catch (problem) {
      setText(content);
      if (textRef.current) textRef.current.textContent = content;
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
          <button type="button" aria-label="Жирный" title="Жирный" onClick={() => format("bold")} className="cursor-pointer rounded p-1.5 hover:bg-white"><Bold className="size-4" /></button>
          <button type="button" aria-label="Курсив" title="Курсив" onClick={() => format("italic")} className="cursor-pointer rounded p-1.5 hover:bg-white"><Italic className="size-4" /></button>
          <button type="button" aria-label="Зачёркнутый" title="Зачёркнутый" onClick={() => format("strikeThrough")} className="cursor-pointer rounded p-1.5 hover:bg-white"><Strikethrough className="size-4" /></button>
          <button type="button" aria-label="Подчёркнутый" title="Подчёркнутый" onClick={() => format("underline")} className="cursor-pointer rounded p-1.5 hover:bg-white"><Underline className="size-4" /></button>
          <button type="button" aria-label="Добавить ссылку" title="Добавить ссылку" onClick={openLinkDialog} className="cursor-pointer rounded p-1.5 hover:bg-white"><Link2 className="size-4" /></button>
          <button type="button" aria-label="Маркированный список" title="Маркированный список" onClick={makeList} className="cursor-pointer rounded p-1.5 hover:bg-white"><List className="size-4" /></button>
        </div>}
        {linkOpen && <div className="mb-2 space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-2">
          <input value={linkText} onChange={(event) => setLinkText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); addLink(); } }} placeholder="Отображаемый текст" className="h-8 w-full rounded border border-slate-200 px-2 text-sm" />
          <div className="flex gap-2"><input value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); addLink(); } }} placeholder="Ссылка URL" className="h-8 min-w-0 flex-1 rounded border border-slate-200 px-2 text-sm" /><button type="button" onClick={addLink} className="shrink-0 cursor-pointer rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white">Вставить</button></div>
        </div>}
        <div className="flex items-end rounded-xl border border-slate-200 bg-white focus-within:ring-2 focus-within:ring-slate-300" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void addFiles(event.dataTransfer.files); }}>
          <button type="button" aria-label="Форматирование текста" title="Форматирование текста" onClick={() => setFormattingOpen((current) => !current)} className={cn("m-1 rounded p-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100", formattingOpen && "bg-blue-50 text-blue-700")}>Aa</button>
          <div className="relative">
            <button type="button" aria-label="Смайлики" title="Смайлики" onClick={() => setEmojiOpen((current) => !current)} className="m-1 cursor-pointer rounded p-1.5 text-slate-500 hover:bg-slate-100"><Smile className="size-4" /></button>
            {emojiOpen && <div className="absolute bottom-9 left-0 z-10 grid w-48 grid-cols-6 gap-1 rounded-xl border bg-white p-2 shadow-lg">{["😀","😉","😂","😍","👍","🙏","🔥","🎉","✅","⭐","💡","❤️"].map((emoji) => <button key={emoji} type="button" className="rounded p-1 text-lg hover:bg-slate-100" onClick={() => { insertAtCursor(emoji); setEmojiOpen(false); }}>{emoji}</button>)}</div>}
          </div>
          <button type="button" aria-label="Приложить файл" title="Приложить файл" onClick={() => fileRef.current?.click()} className="m-1 cursor-pointer rounded p-1.5 text-slate-500 hover:bg-slate-100"><Paperclip className="size-4" /></button>
          <div ref={textRef} contentEditable role="textbox" aria-multiline="true" data-placeholder="Напишите сообщение в чат" onInput={syncEditor} onPaste={(event) => { event.preventDefault(); document.execCommand("insertText", false, event.clipboardData.getData("text/plain")); }} className="chat-editor min-h-10 max-h-40 flex-1 resize-none no-scrollbar overflow-y-auto border-0 px-1 py-2 text-sm leading-5 outline-none" onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.closest("form")?.requestSubmit();
            }
          }} />
          <Button type="submit" size="icon" aria-label="Отправить сообщение" disabled={sending || (!text.trim() && !attachments.length)} className="m-1 size-8 shrink-0 cursor-pointer">{sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}</Button>
        </div>
        <input ref={fileRef} type="file" multiple className="hidden" onChange={(event) => { void addFiles(event.target.files ?? []); event.target.value = ""; }} />
      </form>
    </aside>
  );
}
