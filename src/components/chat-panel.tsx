"use client";
/* eslint-disable @next/next/no-img-element -- chat attachments are local data URLs */

import { MailPlus, ArrowLeft, Bold, ChevronDown, ClipboardList, Copy, Download, File as FileIcon, FolderOpen, Forward, Italic, Loader2, Link2, List, MoreVertical, Palette, Paperclip, Pencil, Pin, PinOff, Reply, Search, Send, Smile, SmilePlus, Bell, Star, Strikethrough, Underline, X, ZoomIn , ListOrdered, RemoveFormatting, MoreHorizontal, Undo2, Redo2, Heading2, Quote, Plus, Check } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ImageLightbox } from "@/components/image-lightbox";
import { Button } from "@/components/ui/button";
import { TaskTimelinePanel } from "@/components/task-timeline";
import type { ChatAttachment, Priority, Profile, Sticker, SystemStickerGroup, TaskComment } from "@/lib/types";
import type { CardStickerGroup } from "@/components/task-sticker-controls";
import { cn } from "@/lib/utils";
import { AssigneeAvatar, TaskStickerControls } from "@/components/task-sticker-controls";
import { taskDeadline } from "@/lib/deadlines";
import { buildStickerFilters } from "@/lib/sticker-filters";
import { normalizeCustomsDeclarations, type CustomsDeclaration, type ProjectMember, type Task } from "@/lib/types";
import { initials } from "@/lib/utils";
import { alphaColor, readableForeground, softBackground } from "@/lib/color";
import { CHAT_BACKGROUND_PRESETS, CHAT_THEMES, chatPatternDataUrl, getChatTheme, isDarkHex, readChatAppearance, writeChatAppearance, type ChatAppearance, type ChatThemeId } from "@/lib/chat-themes";


type EmojiItem = { emoji: string; name: string };
type EmojiGroup = { id: string; label: string; items: EmojiItem[] };

function emojiItems(label: string, values: string): EmojiItem[] {
  return values.split(" ").filter((part) => part.includes("|")).map((part) => {
    const [emoji, ...name] = part.split("|");
    return { emoji, name: `${name.join(" ") || label}`.replaceAll("_", " ") };
  });
}

const systemRequirementLabels: Record<SystemStickerGroup, string> = { assignee: "Исполнитель", deadline: "Дедлайн", priority: "Приоритет" };

const emojiGroups: EmojiGroup[] = [
  { id: "people", label: "Смайлики и люди", items: emojiItems("смайлик", "😀|улыбка 😃|радость 😄|смех 😁|довольный 😆|хохот 😅|кавычки 🤣|хохот 😉|подмигивание 😊|мило 😇|ангел 🙂|улыбка 🙃|перевернутый 😍|влюбленный 😘|поцелуй 😋|вкусно 😜|язык 🤪|безумный 🤔|думает 🤨|сомнение 😐|нейтральный 😑|без_эмоций 😶|молчание 🙄|закатить_глаза 😏|ухмылка 😒|недовольный 😞|грустный 😔|печальный 😟|тревога 😕|растерянный 🙁|грусть ☹️|грусть 😣|страдание 😖|мучение 😫|усталость 😩|тоска 🥺|умоляющий 😢|плач 😭|рыдание 😤|злость 😠|сердитый 😡|ярость 🤬|мат 🤯|взрыв 😳|шок 🥵|жарко 🥶|холодно 😱|страх 😨|испуг 😰|пот 😥|облегчение 😓|пот 🤗|обнимаю 🤭|секрет 🤫|тихо 🤥|ложь 😴|сон 💤|сон 🤤|слюна 😪|сонный 🙌|ура 👏|аплодисменты 🙏|спасибо 👍|лайк 👎|дизлайк 👊|кулак ✊|кулак 🤝|рукопожатие 💪|сила 👋|привет ✌️|победа 🤞|удача 👌|ок 👀|глаза") },
  { id: "nature", label: "Животные и природа", items: emojiItems("природа", "🐶|собака 🐱|кошка 🐭|мышь 🐹|хомяк 🐰|кролик 🦊|лиса 🐻|медведь 🐼|панда 🐨|коала 🐯|тигр 🦁|лев 🐮|корова 🐷|свинья 🐸|лягушка 🐵|обезьяна 🐔|курица 🐧|пингвин 🐦|птица 🦆|утка 🦉|сова 🦄|единорог 🐝|пчела 🦋|бабочка 🐌|улитка 🐞|божья_коровка 🌱|росток 🌲|дерево 🌳|дерево 🌴|пальма 🌵|кактус 🌷|тюльпан 🌹|роза 🌻|подсолнух 🌼|цветок 🌸|сакура 🍀|клевер 🍁|лист ⭐|звезда 🌟|звезда ✨|блеск ⚡|молния 🔥|огонь 🌈|радуга ☀️|солнце 🌙|луна ❄️|снег ☁️|облако 🌊|волна") },
  { id: "food", label: "Еда и напитки", items: emojiItems("еда", "🍎|яблоко 🍐|груша 🍊|апельсин 🍋|лимон 🍌|банан 🍉|арбуз 🍇|виноград 🍓|клубника 🫐|черника 🍒|вишня 🍑|персик 🥭|манго 🍍|ананас 🥝|киви 🍅|помидор 🥑|авокадо 🥕|морковь 🌽|кукуруза 🥔|картофель 🍞|хлеб 🥐|круассан 🧀|сыр 🍕|пицца 🍔|бургер 🍟|фри 🌭|хотдог 🍿|попкорн 🍩|пончик 🍪|печенье 🎂|торт 🍰|торт 🍫|шоколад 🍬|конфета ☕|кофе 🍵|чай 🥤|напиток 🍺|пиво 🍷|вино 🥂|бокалы") },
  { id: "activity", label: "Активность и праздник", items: emojiItems("активность", "⚽|футбол 🏀|баскетбол 🏈|американский_футбол ⚾|бейсбол 🎾|теннис 🏐|волейбол 🏓|пингпонг 🏸|бадминтон 🥊|бокс ⛳|гольф 🎣|рыбалка 🎽|бег 🛹|скейт 🎿|лыжи 🏆|кубок 🥇|медаль 🥈|медаль 🥉|медаль 🎉|праздник 🎊|праздник 🎈|шарик 🎁|подарок 🎂|день_рождения 🎄|елка 🎃|хэллоуин 🎆|фейерверк 🎇|фейерверк ✨|искры") },
  { id: "objects", label: "Объекты и работа", items: emojiItems("объект", "💡|идея 📌|закреплено 📍|метка 📎|скрепка ✂️|ножницы 📋|план 📝|заметка 📄|документ 📁|папка 📊|график 📈|рост 📉|падение 📅|календарь ⏰|будильник ⏱️|таймер ⏲️|таймер ⌛|часы 💻|компьютер 📱|телефон ☎️|телефон 📷|камера 🔍|поиск 🔒|замок 🔑|ключ 🔧|инструмент 🔨|молоток ⚙️|настройки 📦|коробка ✉️|письмо 📧|почта 🚀|запуск 🛠️|инструменты") },
  { id: "symbols", label: "Символы", items: emojiItems("символ", "❤️|сердце 🧡|сердце 💛|сердце 💚|сердце 💙|сердце 💜|сердце 🖤|сердце 🤍|сердце 🤎|сердце 💔|разбитое 💯|сто ✅|готово ✔️|да ❌|нет ⚠️|внимание ❗|важно ❓|вопрос ♻️|переработка 🔴|красный 🟠|оранжевый 🟡|желтый 🟢|зеленый 🔵|синий 🟣|фиолетовый ⚫|черный ⚪|белый ➕|плюс ➖|минус ➡️|стрелка ⬅️|стрелка ⬆️|стрелка ⬇️|стрелка") },
];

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
  defaultTaskColumnId?: string;
  forwardTargets?: { key: string; label: string; endpoint: string }[];
  localProjectName?: string;
  requiredStickerGroups?: [string, Sticker[]][];
  requiredSystemGroups?: SystemStickerGroup[];
  cardStickerGroups?: CardStickerGroup[];
  pinLabelOptions?: string[];
  customLists?: { id: string; name: string; items: string[] }[];
  jumpMessageId?: string | null;
  onJumpHandled?: () => void;
  accentColor?: string;
};

async function apiJson<T>(response: Response, fallback: string): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? fallback);
  return data as T;
}

function attachmentDisplayName(name: string) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

function attachmentFormat(file: ChatAttachment) {
  const extension = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (file.type.includes("pdf") || extension === "pdf") return { label: "PDF", tone: "border-red-200 bg-red-50 text-red-700" };
  if (["doc", "docx"].includes(extension)) return { label: "DOC", tone: "border-blue-200 bg-blue-50 text-blue-700" };
  if (["xls", "xlsx", "csv"].includes(extension)) return { label: extension === "csv" ? "CSV" : "XLS", tone: "border-green-200 bg-green-50 text-green-700" };
  if (extension === "xml") return { label: "XML", tone: "border-orange-200 bg-orange-50 text-orange-700" };
  if (["ppt", "pptx"].includes(extension)) return { label: "PPT", tone: "border-orange-200 bg-orange-50 text-orange-700" };
  if (["zip", "rar", "7z"].includes(extension)) return { label: extension.toUpperCase(), tone: "border-purple-200 bg-purple-50 text-purple-700" };
  if (["txt", "md"].includes(extension)) return { label: "TXT", tone: "border-slate-200 bg-slate-50 text-slate-700" };
  return { label: extension ? extension.slice(0, 4).toUpperCase() : "FILE", tone: "border-slate-200 bg-slate-50 text-slate-700" };
}

function downloadAttachment(file: ChatAttachment) {
  const link = document.createElement("a");
  link.href = file.dataUrl.startsWith("/api/files/") ? `${file.dataUrl}?download=1` : file.dataUrl;
  link.download = file.name;
  link.click();
}

function opensInlineSafely(file: ChatAttachment) {
  const type = file.type.toLowerCase();
  return type === "application/pdf" || type === "application/json" || type.startsWith("text/plain") || (type.startsWith("image/") && type !== "image/svg+xml");
}

function openAttachment(file: ChatAttachment) {
  if (!opensInlineSafely(file)) {
    downloadAttachment(file);
    return;
  }
  if (file.dataUrl.startsWith("/api/files/")) {
    window.open(file.dataUrl, "_blank", "noopener,noreferrer");
    return;
  }
  try {
    const [meta, data] = file.dataUrl.split(",", 2);
    const mime = meta.match(/data:([^;]+)/)?.[1] ?? file.type;
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    window.open(url, "_blank", "noopener,noreferrer");
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    window.open(file.dataUrl, "_blank", "noopener,noreferrer");
  }
}

function FileAttachment({ file, background, dark }: { file: ChatAttachment; background: string; dark: boolean }) {
  const format = attachmentFormat(file);
  const downloadHref = file.dataUrl.startsWith("/api/files/") ? `${file.dataUrl}?download=1` : file.dataUrl;
  return <div style={{ backgroundColor: background }} className={cn("mt-2 flex max-w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs", dark ? "text-slate-100" : "text-slate-800")}>
    <a href={downloadHref} download={file.name} aria-label={`Скачать ${file.name}`} title={`Скачать ${file.name}`} className="group/download relative block size-8 shrink-0 cursor-pointer">
      <span className={cn("flex size-8 items-center justify-center rounded-md border text-[9px] font-bold transition group-hover/download:opacity-0", format.tone)}>{format.label}</span>
      <Download aria-hidden className="absolute inset-0 m-auto size-4 opacity-0 transition group-hover/download:opacity-100" />
    </a>
    <button type="button" title={file.name} onClick={() => openAttachment(file)} className="min-w-0 max-w-[170px] cursor-pointer truncate text-left underline-offset-2 hover:underline">{attachmentDisplayName(file.name)}</button>
  </div>;
}


const pathSegmentRe = String.raw`[^\s\\/:*?"<>|()\[\]"'*,;]+`;
const windowsPathSplit = String.raw`"(?:[A-Za-z]:\\|\\\\)[^"\n]*"` + "|" + String.raw`(?:[A-Za-z]:\\|\\\\)(?:SEG(?:\\SEG| (?![A-Za-z]:\\|\\\\)(?=\S*\\)SEG)*)?`.replaceAll("SEG", pathSegmentRe);
const windowsPathTest = new RegExp(`^(?:${windowsPathSplit})$`);

function renderInline(text: string, keyPrefix = "", onWindowsPath?: (path: string, element: HTMLElement) => void): ReactNode[] {
  return text.split(new RegExp(`(\\[[^\\]\\n]+\\]\\(https?:\\/\\/[^\\s)]+\\)|${windowsPathSplit}|\\*\\*[^*\\n]+\\*\\*|\\*[^*\\n]+\\*|~~[^~\\n]+~~|<u>[^\\n]+?<\\/u>)`, "g")).map((part, index) => {
    const key = `${keyPrefix}${index}`;
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (link) return <a key={key} href={link[2]} target="_blank" rel="noreferrer" className="underline">{link[1]}</a>;
    if (windowsPathTest.test(part)) {
      const path = part.replace(/^"|"$/g, "");
      return <button key={key} type="button" title={`Открыть папку: ${path}`} onClick={(event) => onWindowsPath?.(path, event.currentTarget)} className="inline-flex cursor-pointer items-center gap-0.5 break-all rounded px-0.5 font-medium underline decoration-dotted underline-offset-2 hover:bg-black/10"><FolderOpen className="inline size-3.5 shrink-0" />{path}</button>;
    }
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={key}>{renderInline(part.slice(2, -2), `${key}-`, onWindowsPath)}</strong>;
    if (part.startsWith("*") && part.endsWith("*")) return <em key={key}>{renderInline(part.slice(1, -1), `${key}-`, onWindowsPath)}</em>;
    if (part.startsWith("~~") && part.endsWith("~~")) return <s key={key}>{renderInline(part.slice(2, -2), `${key}-`, onWindowsPath)}</s>;
    if (part.startsWith("<u>") && part.endsWith("</u>")) return <u key={key}>{renderInline(part.slice(3, -4), `${key}-`, onWindowsPath)}</u>;
    return part;
  });
}

function renderFormatted(content: string, onWindowsPath?: (path: string, element: HTMLElement) => void) {
  return content.split("\n").map((line, lineIndex, lines) => <span key={lineIndex}>
    {line.startsWith("- ") || line.startsWith("• ") ? <span className="flex gap-1"><span className="font-bold">•</span><span>{renderInline(line.slice(2), "", onWindowsPath)}</span></span> : renderInline(line, "", onWindowsPath)}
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

function PinLabelEditor({ value, options, openUp, onChange, onSave, onCancel }: { value: string; options: string[]; openUp: boolean; onChange: (value: string) => void; onSave: () => void; onCancel: () => void }) {
  const [optionsOpen, setOptionsOpen] = useState(true);
  return <div className="relative mt-2">
    <div className="flex h-7 items-center rounded border border-slate-300 bg-white text-slate-900 focus-within:border-blue-500">
      <button type="button" aria-label={optionsOpen ? "Скрыть варианты закрепа" : "Показать варианты закрепа"} title="Варианты закрепа" onClick={() => setOptionsOpen((current) => !current)} className="flex h-full cursor-pointer items-center px-1.5 text-slate-500 hover:text-blue-700"><ChevronDown className={cn("size-3.5 transition-transform", !optionsOpen && "-rotate-90")} /></button>
      <input autoFocus value={value} onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onSave(); } if (event.key === "Escape") { event.preventDefault(); onCancel(); } }} placeholder="Название закрепа" className="h-full min-w-0 flex-1 bg-transparent px-1 text-xs outline-none" />
      <button type="button" disabled={!value.trim()} onClick={onSave} className="flex h-full cursor-pointer items-center px-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 disabled:text-slate-300">Сохранить</button>
      <button type="button" aria-label="Отменить закрепление" title="Отменить" onClick={onCancel} className="flex h-full cursor-pointer items-center px-1.5 text-slate-400 hover:text-red-600"><X className="size-3.5" /></button>
    </div>
    {optionsOpen && options.length ? <div className={cn("absolute left-0 z-30 max-h-44 w-48 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 text-slate-800 shadow-xl", openUp ? "bottom-full mb-1" : "top-full mt-1")}>
      {options.map((option) => <button key={option} type="button" onClick={() => onChange(option)} className="block w-full cursor-pointer truncate px-3 py-1.5 text-left text-xs hover:bg-blue-50">{option}</button>)}
    </div> : null}
  </div>;
}

const DESC_ALLOWED_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "S", "STRIKE", "UL", "OL", "LI", "A", "H2", "H3", "BLOCKQUOTE", "P", "BR", "DIV", "SPAN", "FONT"]);
function sanitizeDescriptionHtml(html: string): string {
  if (!/<[a-zA-Z]/.test(html) && !/&(amp|lt|gt|quot|nbsp|#\d+);/.test(html)) {
    const escaped = html.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return escaped.replace(/\n/g, "<br>");
  }
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, iframe, object, embed, form, input, textarea, select, button, noscript, template").forEach((el) => el.remove());
  const walk = (node: Element | ChildNode) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element;
        if (!DESC_ALLOWED_TAGS.has(el.tagName)) {
          const parent = el.parentNode;
          while (el.firstChild) parent?.insertBefore(el.firstChild, el);
          parent?.removeChild(el);
          continue;
        }
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          const isHref = el.tagName === "A" && name === "href" && /^(https?:\/\/|mailto:|\/|#)/i.test(attr.value);
          if (!isHref) el.removeAttribute(attr.name);
        }
        if (el.tagName === "A") {
          el.setAttribute("target", "_blank");
          el.setAttribute("rel", "noopener noreferrer");
        }
        walk(el);
      } else if (child.nodeType !== Node.TEXT_NODE) {
        child.parentNode?.removeChild(child);
      }
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

function FragmentRow({ name, reason, userId, profilesById }: { name: string; reason: string; userId?: string; profilesById?: Map<string, Profile> }) {
  return <>
    <span className="flex min-w-0 items-center gap-1.5 text-slate-700">
      {userId ? <AssigneeAvatar userId={userId} profile={profilesById?.get(userId)} className="size-5 text-[8px]" /> : null}
      <span className="truncate">{name}</span>
    </span>
    <span className="text-slate-500">{reason}</span>
  </>;
}

export function ChatPanel({ open, onBack, endpoint, title, subtitle, emptyText, profilesById, currentUserId, realtimeTick = 0, localProjectId, target, defaultTaskColumnId, forwardTargets = [], localProjectName, requiredStickerGroups = [], requiredSystemGroups = [], cardStickerGroups = [], pinLabelOptions = [], customLists = [], accentColor, jumpMessageId, onJumpHandled, onClose }: ChatPanelProps) {
  const chatKey = target ? (target.kind === "company" ? "company" : target.kind === "personal" ? "personal" : target.kind === "project" ? `project:${target.projectId}` : `task:${target.taskId}`) : (endpoint ?? "default");
  const [messages, setMessages] = useState<TaskComment[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [appearance, setAppearance] = useState<ChatAppearance>(() => readChatAppearance(currentUserId, chatKey));
  const [search, setSearch] = useState("");
  const [filesOnly, setFilesOnly] = useState(false);
  const [aroundId, setAroundId] = useState<string | null>(null);
  const [panelTab, setPanelTab] = useState<"messages" | "description" | "log" | "stages">("messages");
  const [description, setDescription] = useState("");
  const [descriptionLoaded, setDescriptionLoaded] = useState(false);
  const [descriptionSaving, setDescriptionSaving] = useState(false);
  const [descEditing, setDescEditing] = useState(false);
  const [descDraft, setDescDraft] = useState<string | null>(null);
  const descEditorRef = useRef<HTMLDivElement | null>(null);
  const [logEvents, setLogEvents] = useState<{ id: string; actor: string; own: boolean; action: string; detail: string; created_at: string; actor_deleted?: boolean; actor_id?: string | null }[]>([]);
  const [logFilter, setLogFilter] = useState<string>("all");
  const [logDateFrom, setLogDateFrom] = useState<string>("");
  const [logDateTo, setLogDateTo] = useState<string>("");
  const [logSections, setLogSections] = useState<Record<string, boolean>>({ info: true, viewers: false, log: true });
  const [linkedTasks, setLinkedTasks] = useState<{ id: string; title: string; project_id: string; project_name: string; project_color: string; column_title: string; completed_at?: string | null; archived_at?: string | null }[]>([]);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkQuery, setLinkQuery] = useState("");
  const [linkCandidates, setLinkCandidates] = useState<{ id: string; title: string; project_id: string; project_name: string; project_color: string; column_title: string }[]>([]);
  const [linkLoading, setLinkLoading] = useState(false);
  const [taskInfo, setTaskInfo] = useState<{ title?: string; created_at?: string; priority?: string | null; responsible_id?: string | null; assignee_ids?: string[]; sticker_ids?: string[]; deadline?: string | null; created_by?: string | null; role_assignments?: { role: string; userIds: string[]; dtNumber?: string }[]; due_date?: string | null; due_start_date?: string | null; due_time?: string | null; due_start_time?: string | null; due_time_zone?: string | null; reminder_minutes?: number | null; customs_declaration?: unknown; completed_at?: string | null; column_entered_at?: string | null; archived_at?: string | null; column_time_hidden?: boolean; customer_name?: string; contract_id?: string | null; contract_number?: string; contract_date?: string | null } | null>(null);
  const [viewers, setViewers] = useState<{ id: string; name: string; role: string }[]>([]);
  const [rolePickerOpen, setRolePickerOpen] = useState<string | null>(null);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>({});
  const [infoProjectId, setInfoProjectId] = useState<string | null>(null);
  const [infoMemberRows, setInfoMemberRows] = useState<{ user_id: string; role: string; department?: string; full_name?: string | null; email?: string | null; avatar_url?: string | null }[]>([]);
  const [infoStickerRows, setInfoStickerRows] = useState<Sticker[] | null>(null);
  const [subscribed, setSubscribed] = useState(true);
  const [favorite, setFavorite] = useState(false);
  const [formattingOpen, setFormattingOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkText, setLinkText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [emojiQuery, setEmojiQuery] = useState("");
  const [previewImage, setPreviewImage] = useState<{ src: string; name: string } | null>(null);
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try { return JSON.parse(window.localStorage.getItem("avantage-recent-emojis") ?? "[]"); } catch { return []; }
  });
  const [replyTarget, setReplyTarget] = useState<TaskComment | null>(null);
  const [reactionPickerFor, setReactionPickerFor] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [pinLabel, setPinLabel] = useState("");
  const [pinMenuUp, setPinMenuUp] = useState(true);
  const [forwardMessage, setForwardMessage] = useState<TaskComment | null>(null);
  const [forwardTarget, setForwardTarget] = useState("");
  const [taskMessage, setTaskMessage] = useState<TaskComment | null>(null);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskStickerSelection, setTaskStickerSelection] = useState<Record<string, string>>({});
  const [taskSystemSelection, setTaskSystemSelection] = useState<Record<string, string>>({});
  const [taskError, setTaskError] = useState("");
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
    if (aroundId) params.set("around", aroundId);
    const query = params.toString();
    fetch(`${endpoint}${query ? `${endpoint.includes("?") ? "&" : "?"}${query}` : ""}`, { cache: "no-store" })
      .then(async (response) => apiJson<{ comments: TaskComment[] }>(response, "Не удалось загрузить чат"))
      .then((data) => { if (active) setMessages(data.comments); })
      .catch((problem) => { if (active) setError(problem instanceof Error ? problem.message : "Не удалось загрузить чат"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, endpoint, realtimeTick, eventTick, search, filesOnly, aroundId]);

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
    setLinkText(selected);
    setLinkUrl("");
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
    const oversized = accepted.filter((file) => file.size > 15_728_640);
    if (oversized.length) setError("Файл должен быть не больше 15 МБ");
    const readable = accepted.filter((file) => file.size > 0 && file.size <= 15_728_640);
    if (!readable.length) return;
    const scope = target?.kind ?? "personal";
    const projectId = target?.projectId ?? (scope === "task" || scope === "project" ? localProjectId : undefined);
    const uploaded: ChatAttachment[] = [];
    for (const file of readable) {
      const form = new FormData();
      form.append("file", file);
      form.append("scope", scope);
      if (projectId) form.append("projectId", projectId);
      const response = await fetch("/api/files", { method: "POST", body: form }).catch(() => null);
      if (!response?.ok) {
        setError("Не удалось загрузить файл");
        continue;
      }
      const saved = await response.json() as { name: string; type: string; size: number; url: string };
      uploaded.push({ name: saved.name, type: saved.type, size: saved.size, dataUrl: saved.url });
    }
    if (uploaded.length) setAttachments((current) => [...current, ...uploaded].slice(0, 5));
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


  function rememberEmoji(emoji: string) {
    setRecentEmojis((current) => {
      const next = [emoji, ...current.filter((item) => item !== emoji)].slice(0, 18);
      window.localStorage.setItem("avantage-recent-emojis", JSON.stringify(next));
      return next;
    });
  }

  function insertEmoji(emoji: string) {
    insertAtCursor(emoji);
    rememberEmoji(emoji);
    setEmojiOpen(false);
  }

  function visiblePlainText(content: string) {
    return content
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
      .replace(/\*\*([^*\n]+)\*\*/g, "$1")
      .replace(/\*([^*\n]+)\*/g, "$1")
      .replace(/~~([^~\n]+)~~/g, "$1")
      .replace(/<u>([^\n]+?)<\/u>/g, "$1")
      .replace(/^[-•] /gm, "");
  }

  function replaceMessage(comment: TaskComment) {
    setMessages((current) => current.map((message) => message.id === comment.id ? comment : message));
  }

  async function patchMessage(id: string, body: Record<string, unknown>) {
    const response = await fetch(`/api/comments/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await apiJson<{ comment: TaskComment }>(response, "Не удалось изменить сообщение");
    replaceMessage(data.comment);
  }

  async function toggleReaction(message: TaskComment, emoji: string) {
    const response = await fetch(`/api/comments/${message.id}/reactions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emoji }) });
    const data = await apiJson<{ comment: TaskComment }>(response, "Не удалось изменить реакцию");
    replaceMessage(data.comment);
    setReactionPickerFor(null);
  }

  async function deleteMessage(message: TaskComment) {
    const response = await fetch(`/api/comments/${message.id}`, { method: "DELETE" });
    if (!response.ok) return setError("Не удалось удалить сообщение");
    setMessages((current) => current.filter((item) => item.id !== message.id));
    setMenuFor(null);
  }

  async function saveEdit(message: TaskComment) {
    try {
      await patchMessage(message.id, { action: "edit", content: editText.trim() });
      setEditingId(null);
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Не удалось изменить сообщение"); }
  }

  function startPinning(message: TaskComment, anchor: HTMLElement) {
    const bubble = anchor.closest('[id^="chat-message-"]');
    const scrollArea = anchor.closest(".overflow-y-auto");
    if (bubble && scrollArea) {
      const bubbleRect = bubble.getBoundingClientRect();
      const scrollRect = scrollArea.getBoundingClientRect();
      const menuHeight = Math.min(Math.max(pinLabelOptions.length, 1), 6) * 30 + 12;
      const spaceAbove = bubbleRect.top - scrollRect.top;
      const spaceBelow = scrollRect.bottom - bubbleRect.bottom - 36;
      setPinMenuUp(spaceAbove >= menuHeight || spaceAbove >= spaceBelow);
    }
    setPinningId(message.id);
    setPinLabel("");
  }

  async function savePin(message: TaskComment) {
    try {
      await patchMessage(message.id, { action: "pin", label: pinLabel.trim() });
      setPinningId(null);
      setPinLabel("");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Не удалось закрепить сообщение"); }
  }

  async function unpinMessage(message: TaskComment) {
    try { await patchMessage(message.id, { action: "unpin" }); } catch { setError("Не удалось открепить сообщение"); }
  }

  const jumpHandledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!jumpMessageId || !messages.length || jumpHandledRef.current === jumpMessageId) return;
    if (search || filesOnly) {
      const resetTimer = window.setTimeout(() => {
        setSearch("");
        setFilesOnly(false);
      }, 0);
      return () => window.clearTimeout(resetTimer);
    }
    if (!document.getElementById(`chat-message-${jumpMessageId}`)) {
      if (aroundId !== jumpMessageId) {
        const aroundTimer = window.setTimeout(() => setAroundId(jumpMessageId), 0);
        return () => window.clearTimeout(aroundTimer);
      }
      return;
    }
    jumpHandledRef.current = jumpMessageId;
    const timer = window.setTimeout(() => {
      jumpToMessage(jumpMessageId);
      onJumpHandled?.();
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- прыжок выполняется один раз при загрузке целевого сообщения
  }, [jumpMessageId, messages]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setDescriptionLoaded(false);
      setLinkPickerOpen(false);
      setLinkQuery("");
      setLogFilter("all");
      setLogDateFrom("");
      setLogDateTo("");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, chatKey]);

  useEffect(() => {
    if (!open || !chatKey || panelTab === "messages") return;
    let active = true;
    if (panelTab === "description" && !descriptionLoaded) {
      fetch(`/api/chats/meta?key=${encodeURIComponent(chatKey)}`, { cache: "no-store" })
        .then(async (response) => response.ok ? await response.json() as { description?: string } : {})
        .then((data) => { if (active) { setDescription(data.description ?? ""); setDescriptionLoaded(true); } })
        .catch(() => undefined);
    }
    if (panelTab === "log") {
      const activityParams = new URLSearchParams({ key: chatKey });
      if (logDateFrom) activityParams.set("from", new Date(`${logDateFrom}T00:00:00`).toISOString());
      if (logDateTo) activityParams.set("to", new Date(`${logDateTo}T23:59:59.999`).toISOString());
      fetch(`/api/chats/activity?${activityParams.toString()}`, { cache: "no-store" })
        .then(async (response) => response.ok ? await response.json() as { events?: typeof logEvents } : {})
        .then((data) => { if (active) setLogEvents(data.events ?? []); })
        .catch(() => undefined);
      if (target?.kind === "task") {
        fetch(`/api/tasks/${target.taskId}/links`, { cache: "no-store" })
          .then(async (response) => response.ok ? await response.json() as { links?: typeof linkedTasks } : {})
          .then((data) => { if (active) setLinkedTasks(data.links ?? []); })
          .catch(() => undefined);
        fetch(`/api/tasks/${target.taskId}`, { cache: "no-store" })
          .then(async (response) => response.ok ? await response.json() as { task?: Record<string, unknown> } : {})
          .then((data) => {
            if (!active || !data.task) return;
            const raw = data.task as Record<string, unknown>;
            const assigneeIds = Array.isArray(raw.assignee_ids) ? raw.assignee_ids as string[] : Array.isArray(raw.assignees) ? (raw.assignees as { user_id?: string }[]).map((a) => a.user_id ?? "").filter(Boolean) : [];
            setTaskInfo({ ...data.task, assignee_ids: assigneeIds });
            const projectId = (raw.project_id as string) ?? target.projectId ?? localProjectId;
            if (projectId) fetch(`/api/projects/${projectId}/members`, { cache: "no-store" })
              .then(async (response) => response.ok ? await response.json() as { members?: { user_id?: string; id?: string; role?: string }[] } : {})
              .then((membersData) => {
                if (!active) return;
                const list = (membersData.members ?? []).map((member) => {
                  const uid = member.user_id ?? member.id ?? "";
                  const profile = profilesById.get(uid);
                  return { id: uid, name: (member as { full_name?: string | null }).full_name ?? (member as { email?: string | null }).email ?? profile?.full_name ?? profile?.email ?? "Участник", role: member.role ?? "member" };
                }).filter((member) => member.id);
                setViewers(list);
                setInfoProjectId(projectId);
                setInfoMemberRows((membersData.members ?? []) as { user_id: string; role: string; department?: string; full_name?: string | null; email?: string | null; avatar_url?: string | null }[]);
                setInfoStickerRows(null);
                fetch(`/api/projects/${projectId}/stickers`, { cache: "no-store" })
                  .then(async (response) => response.ok ? await response.json() as { stickers?: Sticker[] } : {})
                  .then((stickersData) => { if (active) setInfoStickerRows(stickersData.stickers ?? []); })
                  .catch(() => undefined);
              })
              .catch(() => undefined);
          })
          .catch(() => undefined);
      }
    }
    return () => { active = false; };
  }, [open, chatKey, panelTab, descriptionLoaded, realtimeTick, logDateFrom, logDateTo]);

  useEffect(() => {
    if (!linkPickerOpen || target?.kind !== "task" || !target.taskId) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLinkLoading(true);
      fetch(`/api/tasks/${target.taskId}/links?q=${encodeURIComponent(linkQuery)}`, { cache: "no-store" })
        .then(async (response) => response.ok ? await response.json() as { candidates?: typeof linkCandidates } : {})
        .then((data) => { if (active) setLinkCandidates(data.candidates ?? []); })
        .catch(() => undefined)
        .finally(() => { if (active) setLinkLoading(false); });
    }, 150);
    return () => { active = false; window.clearTimeout(timer); };
  }, [linkPickerOpen, linkQuery, target?.kind, target?.taskId]);

  async function addTaskLink(targetTaskId: string) {
    if (target?.kind !== "task" || !target.taskId) return;
    const response = await fetch(`/api/tasks/${target.taskId}/links`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetTaskId }),
    }).catch(() => null);
    if (response?.ok) {
      setLinkPickerOpen(false);
      setLinkQuery("");
      const refreshed = await fetch(`/api/tasks/${target.taskId}/links`, { cache: "no-store" }).catch(() => null);
      if (refreshed?.ok) {
        const data = await refreshed.json() as { links?: typeof linkedTasks };
        setLinkedTasks(data.links ?? []);
      }
    }
  }

  async function removeTaskLink(targetTaskId: string) {
    if (target?.kind !== "task" || !target.taskId) return;
    setLinkedTasks((current) => current.filter((item) => item.id !== targetTaskId));
    await fetch(`/api/tasks/${target.taskId}/links`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetTaskId }),
    }).catch(() => undefined);
  }

  const infoProfiles = useMemo<Profile[]>(() => infoMemberRows.map((member) => ({ id: member.user_id, email: member.email ?? null, full_name: member.full_name ?? null, avatar_url: member.avatar_url ?? null, created_at: "" })), [infoMemberRows]);
  const effectiveStickerGroups = useMemo<CardStickerGroup[]>(() => {
    if (!infoStickerRows) return cardStickerGroups;
    return buildStickerFilters(infoStickerRows, infoProfiles).filter((filter) => filter.id !== "deadline").map((filter) => ({
      id: filter.id,
      name: filter.name,
      groupName: filter.groupName,
      options: filter.options.filter((option) => option.id !== "assignee:none" && option.id !== "priority:none").map((option, position) => option.sticker ?? {
        id: option.id,
        project_id: infoProjectId ?? "",
        name: option.label,
        color: option.color ?? "#e0f2fe",
        icon: filter.id === "assignee" ? "users" : filter.id === "priority" ? "chart" : "flag",
        group_name: filter.name,
        position,
      }),
    }));
  }, [infoStickerRows, infoProfiles, cardStickerGroups, infoProjectId]);
  const infoMembersFull = useMemo<ProjectMember[]>(() => infoMemberRows.map((member) => ({ project_id: infoProjectId ?? "", user_id: member.user_id, role: member.role as ProjectMember["role"], department: member.department ?? "", created_at: "" })), [infoMemberRows, infoProjectId]);

  async function patchTaskInfo(body: Record<string, unknown>) {
    if (target?.kind !== "task") return;
    const response = await fetch(`/api/tasks/${target.taskId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (!response || !response.ok) throw new Error("Не удалось сохранить изменения задачи");
    const data = await response.json() as { task?: Record<string, unknown> };
    if (data.task) setTaskInfo((current) => ({ ...(current ?? {}), ...(data.task as object) }));
  }

  function roleUserIds(role: string, dtScope = ""): string[] {
    if (!dtScope) {
      if (role === "Исполнители") return taskInfo?.assignee_ids ?? [];
      if (role === "Ответственный") return taskInfo?.responsible_id ? [taskInfo.responsible_id] : [];
    }
    return taskInfo?.role_assignments?.find((item) => item.role === role && (item.dtNumber ?? "") === dtScope)?.userIds ?? [];
  }

  async function toggleRoleUser(role: string, userId: string, dtScope = "") {
    if (!taskInfo) return;
    if (!dtScope && role === "Исполнители") {
      const current = taskInfo.assignee_ids ?? [];
      const next = current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId];
      setTaskInfo({ ...taskInfo, assignee_ids: next });
      await patchTaskInfo({ assigneeIds: next }).catch(() => undefined);
      return;
    }
    if (!dtScope && role === "Ответственный") {
      const next = taskInfo.responsible_id === userId ? null : userId;
      setTaskInfo({ ...taskInfo, responsible_id: next });
      await patchTaskInfo({ responsibleId: next }).catch(() => undefined);
      return;
    }
    await mutateRoles((roles) => {
      const index = roles.findIndex((item) => item.role === role && (item.dtNumber ?? "") === dtScope);
      if (index < 0) return [...roles, { role, userIds: [userId], ...(dtScope ? { dtNumber: dtScope } : {}) }];
      const userIds = roles[index].userIds.includes(userId) ? roles[index].userIds.filter((id) => id !== userId) : [...roles[index].userIds, userId];
      roles[index] = { ...roles[index], userIds };
      return roles;
    });
  }

  async function fetchFreshRoles(): Promise<{ role: string; userIds: string[]; dtNumber?: string }[]> {
    if (target?.kind !== "task") return taskInfo?.role_assignments ?? [];
    const response = await fetch(`/api/tasks/${target.taskId}`, { cache: "no-store" }).catch(() => null);
    if (response?.ok) {
      const data = await response.json() as { task?: Record<string, unknown> };
      const fresh = data.task?.role_assignments;
      if (Array.isArray(fresh)) return (fresh as { role: string; userIds: string[]; dtNumber?: string }[]).map((item) => ({ ...item, userIds: [...item.userIds] }));
    }
    return (taskInfo?.role_assignments ?? []).map((item) => ({ ...item, userIds: [...item.userIds] }));
  }

  async function mutateRoles(mutate: (roles: { role: string; userIds: string[]; dtNumber?: string }[]) => { role: string; userIds: string[]; dtNumber?: string }[]) {
    const roles = mutate(await fetchFreshRoles());
    setTaskInfo((current) => current ? { ...current, role_assignments: roles } : current);
    await patchTaskInfo({ roleAssignments: roles }).catch(() => undefined);
  }

  async function addCustomRole(dtScope = "") {
    const role = (roleDrafts[dtScope] ?? "").trim();
    if (!role || !taskInfo) return;
    if (role.length > 60) { window.alert("Название роли не должно превышать 60 символов"); return; }
    await mutateRoles((roles) => roles.some((item) => item.role === role && (item.dtNumber ?? "") === dtScope) ? roles : [...roles, { role, userIds: [], ...(dtScope ? { dtNumber: dtScope } : {}) }]);
    setRoleDrafts((current) => ({ ...current, [dtScope]: "" }));
  }

  async function removeCustomRole(role: string, dtScope = "") {
    if (!taskInfo) return;
    await mutateRoles((roles) => roles.filter((item) => !(item.role === role && (item.dtNumber ?? "") === dtScope)));
  }

  async function assignInfoSticker(stickerId: string, assigned: boolean) {
    if (target?.kind !== "task" || !taskInfo) return;
    const current = taskInfo.sticker_ids ?? [];
    const next = assigned ? [...new Set([...current, stickerId])] : current.filter((id) => id !== stickerId);
    setTaskInfo({ ...taskInfo, sticker_ids: next });
    await fetch(`/api/tasks/${target.taskId}/stickers`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stickerId, assigned }) }).catch(() => undefined);
  }

  useEffect(() => {
    if (!rolePickerOpen) return;
    function onDocClick(event: MouseEvent) {
      if (!(event.target instanceof Element)) return;
      if (!event.target.closest("[data-role-picker]")) setRolePickerOpen(null);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [rolePickerOpen]);

  function infoAvatar(userId: string, cls?: string) {
    const viewer = viewers.find((v) => v.id === userId);
    const profile = profilesById.get(userId) ?? (viewer ? { id: userId, full_name: viewer.name, email: null, avatar_url: null, created_at: "" } : undefined);
    return <AssigneeAvatar key={userId} userId={userId} profile={profile} className={cls} />;
  }

  async function saveDescription() {
    if (!chatKey || descriptionSaving) return;
    setDescriptionSaving(true);
    const response = await fetch("/api/chats/meta", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: chatKey, description }) }).catch(() => null);
    if (!response || !response.ok) setNotice("Не удалось сохранить описание — попробуйте ещё раз");
    setDescriptionSaving(false);
  }

  function flashBubble(bubble: HTMLElement, color: string) {
    bubble.style.setProperty("--flash-color", color);
    bubble.classList.remove("pin-contour-flash");
    void bubble.offsetWidth;
    bubble.classList.add("pin-contour-flash");
    window.setTimeout(() => bubble.classList.remove("pin-contour-flash"), 1500);
  }

  function jumpToMessage(id: string) {
    setPanelTab("messages");
    const row = document.getElementById(`chat-message-${id}`);
    row?.scrollIntoView({ behavior: "smooth", block: "center" });
    const bubble = row?.querySelector<HTMLElement>("[data-bubble]");
    if (bubble) flashBubble(bubble, getComputedStyle(bubble).borderColor);
  }

  function showNotice(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice((current) => current === message ? "" : current), 6000);
  }

  async function openWindowsPath(path: string, element: HTMLElement) {
    let copied = false;
    try {
      await navigator.clipboard.writeText(path);
      copied = true;
    } catch { /* clipboard unavailable or denied */ }
    const bubble = element.closest<HTMLElement>("[data-bubble]");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 1800);
    fetch(`http://127.0.0.1:17531/open?path=${encodeURIComponent(path)}`, { signal: controller.signal, headers: { "X-Avantage-Helper": "1" } })
      .then(async (response) => {
        window.clearTimeout(timeout);
        const data = await response.json().catch(() => ({})) as { opened?: boolean };
        if (data.opened) {
          showNotice(`Папка открыта: ${path}`);
        } else {
          if (bubble) flashBubble(bubble, "#fca5a5");
          showNotice("Такой папки на этом компьютере нет");
        }
      })
      .catch(() => {
        window.clearTimeout(timeout);
        showNotice(copied
          ? "Путь скопирован в буфер обмена — вставьте его в адресную строку Проводника. Для автоматического открытия папок запустите помощник Avantage Folder Helper"
          : "Помощник открытия папок не запущен, и путь не удалось скопировать — выделите его в сообщении и скопируйте вручную");
      });
  }

  async function markUnreadFrom(message: TaskComment) {
    setMenuFor(null);
    try {
      await fetch("/api/chats/read-state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatKey, beforeCreatedAt: message.created_at }),
      });
    } catch { /* cursor stays unchanged */ }
  }

  // auto-read: viewing the messages tab moves the read cursor forward
  useEffect(() => {
    if (!open || !chatKey || chatKey === "personal") return;
    const timer = setTimeout(() => {
      void fetch("/api/chats/read-state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatKey }),
      }).catch(() => null);
    }, 800);
    return () => clearTimeout(timer);
    // intentionally once per chat opening — later manual "mark unread" must survive
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, chatKey]);

  async function forwardSelected() {
    if (!forwardMessage || !forwardTarget) return;
    const targetEndpoint = forwardTargets.find((item) => item.key === forwardTarget)?.endpoint;
    if (!targetEndpoint) return;
    const response = await fetch(targetEndpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: forwardMessage.content, attachments: forwardMessage.attachments ?? [] }) });
    if (!response.ok) return setError("Не удалось переслать сообщение");
    setForwardMessage(null);
    setForwardTarget("");
  }

  async function createTaskFromMessage() {
    if (!taskMessage || !taskTitle.trim() || !localProjectId || !defaultTaskColumnId) return;
    const stickerIds = requiredStickerGroups.map(([group]) => taskStickerSelection[group]).filter(Boolean) as string[];
    if (stickerIds.length !== requiredStickerGroups.length || requiredSystemGroups.some((group) => !taskSystemSelection[group])) {
      setTaskError("Выберите обязательные состояния задачи");
      return;
    }
    setTaskError("");
    try {
      const body: Record<string, unknown> = { title: taskTitle.trim(), columnId: defaultTaskColumnId, stickerIds };
      if (requiredSystemGroups.includes("assignee")) body.assigneeId = taskSystemSelection.assignee?.slice("assignee:".length);
      if (requiredSystemGroups.includes("priority")) body.priority = taskSystemSelection.priority?.slice("priority:".length) as Priority;
      if (requiredSystemGroups.includes("deadline")) body.deadline = { start: null, end: taskSystemSelection.deadline ?? null };
      const response = await fetch(`/api/projects/${localProjectId}/tasks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await apiJson<{ task: { id: string } }>(response, "Не удалось создать задачу");
      const commentResponse = await fetch(`/api/tasks/${data.task.id}/comments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: taskMessage.content, attachments: taskMessage.attachments ?? [] }) });
      if (!commentResponse.ok) throw new Error("Задача создана, но сообщение не скопировано в её чат");
      setTaskMessage(null);
      setTaskTitle("");
      setTaskStickerSelection({});
      setTaskSystemSelection({});
    } catch (problem) {
      setTaskError(problem instanceof Error ? problem.message : "Не удалось создать задачу");
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!endpoint || (!text.trim() && !attachments.length) || sending) return;
    const content = text.trim();
    const sentAttachments = attachments;
    const sentReplyTarget = replyTarget;
    setText("");
    if (textRef.current) textRef.current.innerHTML = "";
    setAttachments([]);
    setReplyTarget(null);
    setSending(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content, attachments: sentAttachments, replyTo: sentReplyTarget ? { id: sentReplyTarget.id, userId: sentReplyTarget.user_id, author: profilesById.get(sentReplyTarget.user_id)?.full_name || profilesById.get(sentReplyTarget.user_id)?.email || "Участник", content: visiblePlainText(sentReplyTarget.content).slice(0, 500) } : null }) });
      const data = await apiJson<{ comment: TaskComment }>(response, "Не удалось отправить сообщение");
      setMessages((current) => [...current, data.comment]);
    } catch (problem) {
      setText(content);
      if (textRef.current) textRef.current.textContent = content;
      setAttachments(sentAttachments);
      setReplyTarget(sentReplyTarget);
      setError(problem instanceof Error ? problem.message : "Не удалось отправить сообщение");
    } finally {
      setSending(false);
    }
  }


  const taskStickerIds = requiredStickerGroups.map(([group]) => taskStickerSelection[group]).filter(Boolean);
  const requiredTaskSelectionsComplete = taskStickerIds.length === requiredStickerGroups.length && requiredSystemGroups.every((group) => Boolean(taskSystemSelection[group]));
  const pinnedMessages = messages.filter((message) => message.pinned_label && message.pinned_at);
  const accentForeground = accentColor ? readableForeground(accentColor) : null;
  const headerBg = accentColor ? softBackground(accentColor) : undefined;
  const theme = getChatTheme(appearance.theme);
  const canvasBackground = appearance.background ?? (theme.id === "light" && accentColor ? `color-mix(in srgb, ${accentColor} 68%, white)` : theme.canvasBg);
  const darkCanvas = appearance.background ? isDarkHex(appearance.background) : theme.isDark;
  const canvasPattern = chatPatternDataUrl(darkCanvas);

  function updateAppearance(patch: Partial<ChatAppearance>) {
    setAppearance((current) => {
      const next: ChatAppearance = { ...current, ...patch };
      writeChatAppearance(currentUserId, chatKey, next);
      return next;
    });
  }
  const query = emojiQuery.trim().toLowerCase();
  const allEmojis = emojiGroups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.label })));
  const visibleEmojiGroups = query
    ? [{ id: "search", label: "Результаты поиска", items: allEmojis.filter((item) => `${item.name} ${item.group}`.toLowerCase().includes(query)).slice(0, 80) }]
    : [
        ...(recentEmojis.length ? [{ id: "recent", label: "Недавние", items: recentEmojis.map((emoji) => allEmojis.find((item) => item.emoji === emoji) ?? { emoji, name: "недавний" }) }] : []),
        ...emojiGroups,
      ];

  return (
    <aside style={accentColor ? { backgroundColor: softBackground(accentColor), borderColor: alphaColor(readableForeground(accentColor), 0.35), boxShadow: `-12px 0 32px ${alphaColor(readableForeground(accentColor), 0.18)}` } : undefined} className={cn("fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl transition-[transform,translate,visibility] duration-200", open ? "visible translate-x-0" : "invisible translate-x-full")} aria-hidden={!open}>
      <div className="border-b border-slate-200 p-4">
        <div className="flex items-start gap-3">
          {onBack && <button type="button" aria-label="К списку всех чатов" title="К списку всех чатов" onClick={onBack} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><ArrowLeft className="size-5" /></button>}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate-500">{subtitle}</p>
            <h2 className="truncate text-lg font-semibold">{title}</h2>
          </div>
          <button type="button" aria-label="Поиск по чату" title="Поиск" onClick={() => { setSearchOpen((v) => !v); if (searchOpen) setSearch(""); }} className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100"><Search className="size-4" /></button>
          <button type="button" aria-label="Оформление чата" title="Оформление чата" onClick={() => setAppearanceOpen((v) => !v)} className={cn("cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100", appearanceOpen && "bg-blue-50 text-blue-700")}><Palette className="size-4" /></button>
          <button type="button" aria-label="Файлы чата" title="Файлы" onClick={() => { setPanelTab("messages"); setFilesOnly((v) => !v); }} className={cn("cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100",filesOnly&&"bg-blue-50 text-blue-700")}><Paperclip className="size-4" /></button>
          <button type="button" aria-label="Избранное" title="Избранное" onClick={() => void toggleFavorite()} className={cn("cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100",favorite&&"text-yellow-500")}><Star className="size-4" fill={favorite?"currentColor":"none"} /></button>
          <button type="button" aria-label="Уведомления чата" title="Уведомления" onClick={() => void toggleSubscribed()} className={cn("cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100",!subscribed&&"text-slate-300")}><Bell className="size-4" fill={subscribed?"currentColor":"none"} /></button>
          <button type="button" aria-label="Закрыть чат" onClick={onClose} className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><X className="size-5" /></button>
        </div>
        {pinnedMessages.length ? <div className="no-scrollbar mt-2 flex gap-1 overflow-x-auto">{pinnedMessages.map((message) => <button key={message.id} type="button" title={`Перейти к закрепу: ${message.pinned_label}`} onClick={() => jumpToMessage(message.id)} className="flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-xs text-amber-800 hover:bg-amber-100"><Pin className="size-3" />{message.pinned_label}</button>)}</div> : null}
        {appearanceOpen ? <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-white/95 p-3 text-xs text-slate-700 shadow-sm">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-medium text-slate-800">Тема оформления</span>
              {(appearance.theme !== "light" || appearance.background) ? <button type="button" onClick={() => updateAppearance({ theme: "light", background: undefined })} className="cursor-pointer text-[11px] text-blue-600 hover:underline">Сбросить</button> : null}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {CHAT_THEMES.map((item) => <button key={item.id} type="button" aria-pressed={appearance.theme === item.id} onClick={() => updateAppearance({ theme: item.id as ChatThemeId })} className={cn("flex cursor-pointer flex-col items-center gap-1 rounded-lg border px-2 py-1.5 transition", appearance.theme === item.id ? "border-blue-600 bg-blue-50/70 text-blue-800" : "border-slate-200 bg-white hover:bg-slate-50")}>
                <span className="flex h-4 w-full overflow-hidden rounded border border-slate-300/60">
                  {item.preview.map((swatch, idx) => <span key={idx} className="flex-1" style={{ backgroundColor: swatch }} />)}
                </span>
                <span className="font-medium">{item.label}</span>
              </button>)}
            </div>
          </div>
          <div>
            <span className="mb-1.5 block font-medium text-slate-800">Фон области сообщений</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {CHAT_BACKGROUND_PRESETS.map((preset) => {
                const active = (appearance.background ?? "") === preset.value;
                return <button key={preset.label} type="button" aria-label={`Фон: ${preset.label}`} title={preset.label} onClick={() => updateAppearance({ background: preset.value || undefined })} className={cn("flex size-6 cursor-pointer items-center justify-center rounded-full border transition", active ? "ring-2 ring-blue-600 ring-offset-1" : "border-slate-300 hover:scale-105")} style={{ backgroundColor: preset.value || (accentColor ? softBackground(accentColor) : theme.canvasBg) }}>{!preset.value ? <span className="text-[10px] font-semibold text-slate-600">А</span> : null}</button>;
              })}
              <label title="Выбрать свой цвет фона" className="relative flex size-6 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-dashed border-slate-400 bg-white text-[11px] font-semibold text-slate-600 hover:border-blue-500">
                +
                <input type="color" aria-label="Свой цвет фона" value={appearance.background ?? theme.canvasBg} onChange={(event) => updateAppearance({ background: event.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
              </label>
            </div>
          </div>
        </div> : null}
        {searchOpen && <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Поиск по сообщениям..." className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />}
        <div className="mt-3 flex gap-1 border-t border-slate-100 pt-2">
          {([["messages", "Сообщения"], ["description", "Описание"], ...(target?.kind === "task" ? [["stages", "Этапы"] as const] : []), ["log", "Инфо"]] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={panelTab === id} onClick={() => { if (panelTab === "description" && descEditing && descEditorRef.current) setDescDraft(descEditorRef.current.innerHTML); setPanelTab(id); }} className={cn("cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100", panelTab === id && "bg-blue-50 text-blue-700")}>{label}</button>)}
        </div>
      </div>
      <div style={{ backgroundColor: canvasBackground, backgroundImage: canvasPattern, backgroundSize: "240px 240px" }} className={cn("flex-1 overflow-y-auto p-4", panelTab !== "messages" && "hidden")}>
        {loading && messages.length === 0 ? <div className="flex justify-center py-8"><span className={cn("inline-flex items-center rounded-full px-3.5 py-1.5 text-sm shadow-sm", darkCanvas ? "bg-slate-900/80 text-slate-100" : "bg-white/85 text-slate-700")}><Loader2 className="mr-2 size-4 animate-spin" />Загружаем сообщения...</span></div> : null}
        {!loading && messages.length === 0 ? <div className="flex justify-center py-8"><p className={cn("rounded-full px-3.5 py-1.5 text-center text-sm shadow-sm", darkCanvas ? "bg-slate-900/80 text-slate-100" : "bg-white/85 text-slate-700")}>{emptyText}</p></div> : null}
        <div className="space-y-3">
          {messages.filter((message) => (!filesOnly || message.attachments?.length)).map((message) => {
            const profile = profilesById.get(message.user_id);
            const own = message.user_id === currentUserId;
            const bubbleBg = own ? (theme.id === "light" && headerBg ? headerBg : theme.ownBg) : theme.otherBg;
            const bubbleText = own ? theme.ownText : theme.otherText;
            const bubbleMeta = own ? theme.ownMeta : theme.otherMeta;
            const bubbleBorder = !theme.isDark && accentForeground && !appearance.background ? alphaColor(accentForeground, 0.28) : own ? theme.ownBorder : theme.otherBorder;
            return <div id={`chat-message-${message.id}`} key={message.id} className={cn("group flex scroll-mt-24 rounded-xl transition-shadow", own && "flex-row-reverse")}>
              <div style={{ backgroundColor: bubbleBg, color: bubbleText, border: `1px solid ${bubbleBorder}`, boxShadow: theme.isDark ? "0 2px 10px rgba(2, 6, 23, 0.35)" : "0 1px 4px rgba(15, 23, 42, 0.08)" }} data-bubble className={cn("relative w-[326px] max-w-full rounded-2xl px-3 py-2", own ? "rounded-tr-sm" : "rounded-tl-sm")}>
                <div style={{ color: bubbleMeta }} className="mb-1 flex items-center gap-2 text-[11px]">
                  <span className="font-medium" style={{ color: bubbleText }}>{profile?.full_name || profile?.email || "Участник"}</span>
                  <span>{new Date(message.created_at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  {message.edited_at ? <span>изменено</span> : null}
                  {message.pinned_label ? <span className="flex items-center gap-0.5"><Pin className="size-3" />{message.pinned_label}</span> : null}
                </div>
                {message.reply_to ? <div style={{ backgroundColor: own ? theme.ownReplyBg : theme.otherReplyBg, borderLeftColor: own ? theme.ownReplyBorder : theme.otherReplyBorder, color: bubbleMeta }} className="mb-1 rounded-lg border-l-2 px-2 py-1 text-xs"><span className="font-medium" style={{ color: bubbleText }}>{message.reply_to.author}</span><p className="line-clamp-2 whitespace-pre-wrap">{message.reply_to.content}</p></div> : null}
                {editingId === message.id ? <div className="space-y-1"><textarea value={editText} onChange={(event) => setEditText(event.target.value)} className="min-h-20 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900" /><div className="flex justify-end gap-1"><button type="button" onClick={() => setEditingId(null)} className="cursor-pointer rounded px-2 py-1 text-xs hover:bg-slate-100 hover:text-slate-900">Отмена</button><button type="button" onClick={() => void saveEdit(message)} disabled={!editText.trim()} className="cursor-pointer rounded bg-blue-600 px-2 py-1 text-xs text-white disabled:opacity-50">Сохранить</button></div></div> : message.content ? <p className="whitespace-pre-wrap break-words text-sm leading-5">{renderFormatted(message.content, openWindowsPath)}</p> : null}
                {message.attachments?.map((file, index) => file.type.startsWith("image/") ? <button key={`${file.name}-${index}`} type="button" aria-label={`Открыть изображение ${file.name}`} onClick={() => setPreviewImage({ src: file.dataUrl, name: file.name })} className="group/image relative mt-2 block cursor-pointer"><img src={file.dataUrl} alt={file.name} className="max-h-40 rounded-lg border border-white/30 object-contain" /><span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg bg-slate-950/0 opacity-0 transition group-hover/image:bg-slate-950/25 group-hover/image:opacity-100"><span className="rounded-full bg-white p-2 text-slate-800 shadow-lg"><ZoomIn aria-hidden className="size-5" /></span></span></button> : <FileAttachment key={`${file.name}-${index}`} file={file} background={own ? theme.ownAttachmentBg : theme.otherAttachmentBg} dark={theme.isDark} />)}
                {message.reactions?.length ? <div className="mt-1.5 flex flex-wrap gap-1">{message.reactions.map((reaction) => <button key={reaction.emoji} type="button" onClick={() => void toggleReaction(message, reaction.emoji)} className={cn("cursor-pointer rounded-full border px-1.5 py-0.5 text-xs", reaction.userIds.includes(currentUserId ?? "") ? "border-blue-400 bg-blue-100 text-slate-900" : theme.isDark ? "border-slate-600 bg-slate-800/80 text-slate-200" : "border-slate-300/70 bg-white/80 text-slate-700")}>{reaction.emoji} {reaction.userIds.length}</button>)}</div> : null}
                {pinningId === message.id ? <PinLabelEditor value={pinLabel} options={pinLabelOptions} openUp={pinMenuUp} onChange={setPinLabel} onSave={() => void savePin(message)} onCancel={() => { setPinningId(null); setPinLabel(""); }} /> : null}
                {editingId === message.id || pinningId === message.id ? null : <div className={cn("absolute -bottom-2 right-2 z-10 flex items-center gap-0.5 rounded-full border border-slate-200 bg-white p-0.5 text-slate-500 opacity-0 shadow-lg transition group-hover:opacity-100")}>
                  <button type="button" aria-label="Реакция" title="Реакция" onClick={() => { setReactionPickerFor(reactionPickerFor === message.id ? null : message.id); setMenuFor(null); }} className="cursor-pointer rounded-full p-1 hover:bg-slate-100"><SmilePlus className="size-3.5" /></button>
                  <button type="button" aria-label="Ответить" title="Ответить" onClick={() => { setReplyTarget(message); textRef.current?.focus(); }} className="cursor-pointer rounded-full p-1 hover:bg-slate-100"><Reply className="size-3.5" /></button>
                  {own ? <button type="button" aria-label="Редактировать" title="Редактировать" onClick={() => { setEditingId(message.id); setEditText(message.content); }} className="cursor-pointer rounded-full p-1 hover:bg-slate-100"><Pencil className="size-3.5" /></button> : null}
                  {message.pinned_label ? <button type="button" aria-label="Открепить" title="Открепить" onClick={() => void unpinMessage(message)} className="cursor-pointer rounded-full p-1 hover:bg-slate-100"><PinOff className="size-3.5" /></button> : <button type="button" aria-label="Закрепить" title="Закрепить" onClick={(event) => startPinning(message, event.currentTarget)} className="cursor-pointer rounded-full p-1 hover:bg-slate-100"><Pin className="size-3.5" /></button>}
                  <button type="button" aria-label="Меню сообщения" title="Меню сообщения" onClick={() => { setMenuFor(menuFor === message.id ? null : message.id); setReactionPickerFor(null); }} className="cursor-pointer rounded-full p-1 hover:bg-slate-100"><MoreVertical className="size-3.5" /></button>
                </div>}
                {reactionPickerFor === message.id ? <div className="absolute bottom-7 right-0 z-20 flex rounded-full border border-slate-200 bg-white p-1 text-base shadow-xl">{["👍","❤️","😂","😮","😢","🎉"].map((emoji) => <button key={emoji} type="button" onClick={() => void toggleReaction(message, emoji)} className="cursor-pointer rounded-full p-1 hover:bg-slate-100">{emoji}</button>)}</div> : null}
                {menuFor === message.id ? <div className="absolute bottom-7 right-0 z-20 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-sm text-slate-700 shadow-xl">
                  <button type="button" onClick={() => { setForwardMessage(message); setMenuFor(null); }} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left hover:bg-slate-100"><Forward className="size-4" />Переслать сообщение</button>
                  <button type="button" onClick={() => { void navigator.clipboard.writeText(visiblePlainText(message.content)); setMenuFor(null); }} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left hover:bg-slate-100"><Copy className="size-4" />Скопировать текст</button>
                  <button type="button" onClick={() => { setTaskMessage(message); setTaskTitle(visiblePlainText(message.content).split("\n")[0].slice(0, 80) || "Новая задача"); setTaskStickerSelection({}); setTaskSystemSelection({}); setTaskError(""); setMenuFor(null); }} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left hover:bg-slate-100"><ClipboardList className="size-4" />Создать задачу</button>
                  {!own && <button type="button" onClick={() => void markUnreadFrom(message)} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left hover:bg-slate-100"><MailPlus className="size-4" />Отметить непрочитанным</button>}
                  {own ? <button type="button" onClick={() => void deleteMessage(message)} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-red-600 hover:bg-red-50"><X className="size-4" />Удалить сообщение</button> : null}
                </div> : null}
              </div>
            </div>;
          })}
        </div>
        <div ref={bottomRef} />
      </div>
      {panelTab === "description" ? <div className="flex-1 overflow-y-auto p-4">
        {!descEditing ? <>
          {description.trim() ? <div className="prose-sm max-w-none rounded-xl border border-slate-200 bg-white p-3 text-sm leading-6 [&_h2]:text-base [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:text-blue-600 [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-slate-500" dangerouslySetInnerHTML={{ __html: sanitizeDescriptionHtml(description) }} /> : <p className="py-8 text-center text-sm text-slate-500">Описания пока нет — добавьте цели, договорённости и важные ссылки этого чата.</p>}
          <div className="mt-2 flex justify-end">
            <button type="button" onClick={() => { if (!descriptionLoaded) return; setDescEditing(true); window.setTimeout(() => { if (descEditorRef.current) { descEditorRef.current.innerHTML = descDraft ?? description; descEditorRef.current.focus(); } }, 0); }} className="cursor-pointer rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">Редактировать описание</button>
          </div>
        </> : <>
          <div className="mb-2 flex flex-wrap items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-1">
            {([["bold", Bold, "Жирный"], ["italic", Italic, "Курсив"], ["underline", Underline, "Подчёркнуть"], ["strikeThrough", Strikethrough, "Зачеркнуть"], ["insertUnorderedList", List, "Список"], ["insertOrderedList", ListOrdered, "Нумерованный список"], ["removeFormat", RemoveFormatting, "Очистить формат"]] as const).map(([cmd, IconCmp, label]) => <button key={cmd} type="button" aria-label={label} title={label} onMouseDown={(event) => event.preventDefault()} onClick={() => document.execCommand(cmd)} className="cursor-pointer rounded p-1.5 text-slate-600 hover:bg-slate-100"><IconCmp className="size-4" /></button>)}
            <button type="button" aria-label="Ссылка" title="Ссылка" onMouseDown={(event) => event.preventDefault()} onClick={() => { const url = window.prompt("Адрес ссылки (https://...)"); if (url) document.execCommand("createLink", false, url); }} className="cursor-pointer rounded p-1.5 text-slate-600 hover:bg-slate-100"><Link2 className="size-4" /></button>
            <div className="group/descmore relative">
              <button type="button" aria-label="Ещё инструменты" title="Ещё" className="cursor-pointer rounded p-1.5 text-slate-600 hover:bg-slate-100"><MoreHorizontal className="size-4" /></button>
              <div className="invisible absolute right-0 top-full z-20 mt-1 flex w-40 flex-col rounded-lg border border-slate-200 bg-white p-1 opacity-0 shadow-lg transition group-hover/descmore:visible group-hover/descmore:opacity-100 group-focus-within/descmore:visible group-focus-within/descmore:opacity-100">
                <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => document.execCommand("formatBlock", false, "h2")} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-100"><Heading2 className="size-3.5" />Заголовок</button>
                <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => document.execCommand("formatBlock", false, "blockquote")} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-100"><Quote className="size-3.5" />Цитата</button>
                <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => document.execCommand("formatBlock", false, "p")} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-100"><RemoveFormatting className="size-3.5" />Обычный текст</button>
                <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => document.execCommand("undo")} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-100"><Undo2 className="size-3.5" />Отменить</button>
                <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => document.execCommand("redo")} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-100"><Redo2 className="size-3.5" />Повторить</button>
              </div>
            </div>
          </div>
          <div ref={(el) => { descEditorRef.current = el; if (el && !el.dataset.descInit) { el.dataset.descInit = "1"; el.innerHTML = descDraft ?? description; } }} contentEditable role="textbox" aria-multiline="true" className="min-h-[50vh] w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-sm leading-6 outline-none focus:border-blue-400 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:text-blue-600 [&_a]:underline" onPaste={(event) => { event.preventDefault(); document.execCommand("insertText", false, event.clipboardData.getData("text/plain")); }} />
          <div className="mt-2 flex items-center justify-end gap-2">
            <button type="button" onClick={() => { setDescDraft(null); setDescEditing(false); }} className="cursor-pointer rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Отмена</button>
            <button type="button" disabled={descriptionSaving} onClick={() => { const html = sanitizeDescriptionHtml((descEditorRef.current?.innerHTML ?? description).replace(/(<div>(<br\s*\/?>)?<\/div>|(<br\s*\/?>))+$/i, "")); if (html.length > 9800) { window.alert("Описание слишком длинное — сократите текст и форматирование"); return; } void (async () => { setDescriptionSaving(true); const response = await fetch("/api/chats/meta", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: chatKey, description: html }) }).catch(() => null); setDescriptionSaving(false); if (!response || !response.ok) { window.alert("Не удалось сохранить описание — попробуйте ещё раз"); return; } setDescription(html); setDescDraft(null); setDescEditing(false); })(); }} className="cursor-pointer rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50">{descriptionSaving ? "Сохраняем..." : "Сохранить"}</button>
          </div>
        </>}
      </div> : null}
      {panelTab === "stages" && target?.kind === "task" && target.taskId ? <div className="flex-1 overflow-y-auto p-4">
        <TaskTimelinePanel taskId={target.taskId} projectId={target.projectId ?? localProjectId ?? ""} customLists={customLists} refreshTick={realtimeTick} />
      </div> : null}
      {panelTab === "log" ? <div className="flex-1 overflow-y-auto p-3">
        {target?.kind === "task" ? <>
          <div className="mb-2 rounded-xl border border-slate-200 bg-white/90 shadow-sm">
            <button type="button" aria-expanded={logSections.info} onClick={() => setLogSections((current) => ({ ...current, info: !current.info }))} className="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left text-sm font-semibold text-slate-800">
              Информация по задаче
              <ChevronDown className={cn("size-4 text-slate-400 transition-transform", !logSections.info && "-rotate-90")} />
            </button>
            {logSections.info ? <div className="space-y-2 px-3 pb-3 text-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Автор и исполнители</p>
              {(() => {
                const fmtDtKey = (decl: { officeCode: string; date: string; number: string }) => `${decl.officeCode}/${decl.date}/${decl.number}`;
                const declarations = taskInfo ? normalizeCustomsDeclarations(taskInfo.customs_declaration) : [];

                const roleRow = (role: string, dtScope: string, isCustom: boolean) => {
                  const pickerKey = `${dtScope}|${role}`;
                  const userIds = roleUserIds(role, dtScope);
                  return <div key={pickerKey} className="flex items-center gap-1.5">
                    <span className="shrink-0 text-slate-700">{role}:</span>
                    <span className="flex items-center">
                      {userIds.length ? userIds.map((id, index) => <button key={id} type="button" title={`${viewers.find((v) => v.id === id)?.name ?? "Участник"} — изменить`} aria-label={`Изменить назначение: ${role}`} onClick={() => setRolePickerOpen(rolePickerOpen === pickerKey ? null : pickerKey)} className="cursor-pointer rounded-full hover:ring-2 hover:ring-blue-400" style={index > 0 ? { marginLeft: -6 } : undefined}>{infoAvatar(id)}</button>) : <span className="text-slate-400">—</span>}
                    </span>
                    <span className="relative" data-role-picker>
                      <button type="button" aria-label={`Назначить: ${role}`} title={`Назначить: ${role}`} onClick={() => setRolePickerOpen(rolePickerOpen === pickerKey ? null : pickerKey)} className="grid size-5 cursor-pointer place-items-center rounded-full border border-dashed border-slate-300 text-slate-400 hover:border-blue-400 hover:text-blue-600">
                        <Plus className="size-3" />
                      </button>
                      {rolePickerOpen === pickerKey ? <div className="absolute left-0 top-full z-30 mt-1 max-h-48 w-48 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                        {userIds.filter((id) => !viewers.some((v) => v.id === id)).map((id) => {
                          const profile = profilesById.get(id);
                          return <button key={id} type="button" onClick={() => { void toggleRoleUser(role, id, dtScope); setRolePickerOpen(null); }} className="flex w-full cursor-pointer items-center gap-2 bg-blue-50 px-2.5 py-1.5 text-left text-xs text-blue-800 hover:bg-slate-100">
                            {infoAvatar(id, "size-5 text-[8px]")}
                            <span className="min-w-0 flex-1 truncate">{profile?.full_name ?? profile?.email ?? "Участник вне проекта"}</span>
                            <Check className="size-3.5 shrink-0 text-blue-600" />
                          </button>;
                        })}
                        {viewers.map((viewer) => {
                          const selected = userIds.includes(viewer.id);
                          return <button key={viewer.id} type="button" onClick={() => { void toggleRoleUser(role, viewer.id, dtScope); setRolePickerOpen(null); }} className={cn("flex w-full cursor-pointer items-center gap-2 px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100", selected && "bg-blue-50 text-blue-800")}>
                            {infoAvatar(viewer.id, "size-5 text-[8px]")}
                            <span className="min-w-0 flex-1 truncate">{viewer.name}</span>
                            {selected ? <Check className="size-3.5 shrink-0 text-blue-600" /> : null}
                          </button>;
                        })}
                        {viewers.length === 0 ? <p className="px-2.5 py-1.5 text-xs text-slate-400">Нет участников</p> : null}
                      </div> : null}
                    </span>
                    {isCustom ? <button type="button" aria-label={`Удалить роль «${role}»`} title={`Удалить роль`} onClick={() => void removeCustomRole(role, dtScope)} className="cursor-pointer rounded p-0.5 text-slate-300 hover:text-red-500"><X className="size-3" /></button> : null}
                  </div>;
                };

                const roleBranch = (scope: string, label: string, isTask: boolean) => {
                  const customRoles = [...new Set((taskInfo?.role_assignments ?? []).filter((item) => (item.dtNumber ?? "") === scope).map((item) => item.role))];
                  const roles = ["Исполнители", "Ответственный", ...customRoles];
                  return <div key={scope || "task"} className={cn("rounded-lg border border-slate-200 bg-white/70 px-2 py-1.5", !isTask && "ml-3 border-l-2 border-l-teal-300")}>
                    <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                      {isTask ? <span className="inline-block h-2 w-2 rounded-full bg-slate-400" /> : <span className="inline-block h-2 w-2 rounded-sm bg-teal-500" />}
                      {label}
                    </p>
                    <div className="space-y-1.5 pl-3.5">
                      {isTask && taskInfo?.created_at ? <div className="flex items-center gap-1.5 text-slate-700"><span>Создано:</span>{taskInfo.created_by ? <span title="Автор">{infoAvatar(taskInfo.created_by, "size-5 text-[8px]")}</span> : null}<span className="text-slate-500">{new Date(taskInfo.created_at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></div> : null}
                      {roles.map((role) => roleRow(role, scope, role !== "Исполнители" && role !== "Ответственный"))}
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <input value={roleDrafts[scope] ?? ""} onChange={(event) => setRoleDrafts((current) => ({ ...current, [scope]: event.target.value }))} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void addCustomRole(scope); } }} maxLength={60} placeholder="Новая роль" className="h-6 w-36 rounded border border-slate-200 px-1.5 text-xs outline-none focus:border-blue-400" />
                        <button type="button" disabled={!(roleDrafts[scope] ?? "").trim()} onClick={() => void addCustomRole(scope)} className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-100 disabled:opacity-40"><Plus className="size-3" />Добавить роль</button>
                      </div>
                    </div>
                  </div>;
                };

                return <>
                  {roleBranch("", "Задача", true)}
                  {declarations.map((decl) => {
                    const key = fmtDtKey(decl);
                    const label = decl.internal ? `ВН ${decl.number}` : `ДТ ${decl.number}`;
                    return roleBranch(key, label, false);
                  })}
                </>;
              })()}
              <div className="group/card pt-1" data-testid="info-stickers">
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">Стикеры</p>
                {taskInfo ? <div className="flex flex-wrap items-center gap-1">
                  <TaskStickerControls
                    groups={effectiveStickerGroups}
                    hidden={[]}
                    deadline={taskDeadline(taskInfo as unknown as Task)}
                    customsDeclarations={normalizeCustomsDeclarations(taskInfo.customs_declaration)}
                    completed={Boolean(taskInfo.completed_at)}
                    columnEnteredAt={taskInfo.column_entered_at}
                    archivedAt={taskInfo.archived_at}
                    columnTimeHidden={Boolean(taskInfo.column_time_hidden)}
                    onColumnTimeVisibility={async (hidden) => {
                      setTaskInfo((c) => c ? { ...c, column_time_hidden: hidden } : c);
                      await patchTaskInfo({ columnTimeHidden: hidden }).catch(() => undefined);
                    }}
                    onDeadlineChange={async (deadline) => { await patchTaskInfo({ deadline }); }}
                    onCustomsDeclarationChange={async (values: CustomsDeclaration[], base: CustomsDeclaration[]) => { await patchTaskInfo({ customsDeclarations: values, customsDeclarationsBase: base }); }}
                    customerName={taskInfo.customer_name ?? ""}
                    onCustomerChange={async (name) => { await patchTaskInfo({ customerName: name }); }}
                    contractId={taskInfo.contract_id ?? null}
                    contractNumber={taskInfo.contract_number ?? ""}
                    contractDate={taskInfo.contract_date ?? null}
                    onContractChange={async (id) => { await patchTaskInfo({ contractId: id }); }}
                    assignedIds={[...(taskInfo.sticker_ids ?? []), ...(taskInfo.assignee_ids ?? []).map((id) => `assignee:${id}`), ...(taskInfo.priority ? [`priority:${taskInfo.priority}`] : [])]}
                    onChange={async (group, sticker, assigned) => {
                      if (group.id === "assignee") {
                        const userId = sticker.id.slice("assignee:".length);
                        const current = taskInfo.assignee_ids ?? [];
                        const next = assigned ? [...new Set([...current, userId])] : current.filter((id) => id !== userId);
                        setTaskInfo((c) => c ? { ...c, assignee_ids: next } : c);
                        await patchTaskInfo({ assigneeIds: next });
                        return;
                      }
                      if (group.id === "priority") {
                        const next = assigned ? sticker.id.slice("priority:".length) : null;
                        setTaskInfo((c) => c ? { ...c, priority: next } : c);
                        await patchTaskInfo({ priority: next });
                        return;
                      }
                      await assignInfoSticker(sticker.id, assigned);
                    }}
                    members={infoMembersFull}
                    profilesById={infoProfiles.length ? new Map([...profilesById, ...infoProfiles.map((profile) => [profile.id, profile] as const)]) : profilesById}
                  />
                </div> : null}
              </div>
              <div className="pt-1" data-testid="info-task-links">
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">Ссылки на другие задачи</p>
                <div className="space-y-1">
                  {linkedTasks.map((linked) => <div key={linked.id} className="group/tlink flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1 text-xs">
                    <Link2 className="size-3.5 shrink-0 text-slate-400" />
                    <a href={`/projects/${linked.project_id}?task=${linked.id}`} className="min-w-0 flex-1 truncate font-medium text-blue-700 hover:underline" title={`${linked.title} (${linked.project_name} · ${linked.column_title})`}>
                      {linked.title}
                    </a>
                    <span className="shrink-0 truncate max-w-[110px] rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-500 border border-slate-200">{linked.column_title}</span>
                    <button type="button" aria-label={`Удалить ссылку на «${linked.title}»`} title="Удалить ссылку" onClick={() => void removeTaskLink(linked.id)} className="cursor-pointer rounded p-0.5 text-slate-300 hover:text-red-500"><X className="size-3" /></button>
                  </div>)}
                  <div className="relative">
                    <button type="button" onClick={() => setLinkPickerOpen((openNow) => !openNow)} className="flex cursor-pointer items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2 py-1 text-xs text-slate-500 hover:border-blue-400 hover:text-blue-600">
                      <Plus className="size-3" /> Добавить ссылку
                    </button>
                    {linkPickerOpen ? <div className="absolute left-0 top-full z-30 mt-1 w-72 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
                      <input value={linkQuery} onChange={(event) => setLinkQuery(event.target.value)} placeholder="Поиск задачи по названию..." autoFocus className="mb-1.5 h-7 w-full rounded border border-slate-200 px-2 text-xs outline-none focus:border-blue-400" />
                      <div className="max-h-48 overflow-y-auto">
                        {linkLoading ? <p className="px-2 py-2 text-xs text-slate-400">Поиск...</p> : null}
                        {!linkLoading && linkCandidates.length === 0 ? <p className="px-2 py-2 text-xs text-slate-400">Подходящих задач не найдено</p> : null}
                        {!linkLoading && linkCandidates.map((candidate) => <button key={candidate.id} type="button" onClick={() => void addTaskLink(candidate.id)} className="flex w-full cursor-pointer flex-col rounded px-2 py-1.5 text-left hover:bg-blue-50">
                          <span className="truncate text-xs font-medium text-slate-800">{candidate.title}</span>
                          <span className="truncate text-[10px] text-slate-400">{candidate.project_name} · {candidate.column_title}</span>
                        </button>)}
                      </div>
                    </div> : null}
                  </div>
                </div>
              </div>
            </div> : null}
          </div>
          <div className="mb-2 rounded-xl border border-slate-200 bg-white/90 shadow-sm">
            <button type="button" aria-expanded={logSections.viewers} onClick={() => setLogSections((current) => ({ ...current, viewers: !current.viewers }))} className="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left text-sm font-semibold text-slate-800">
              Кто видит задачу
              <ChevronDown className={cn("size-4 text-slate-400 transition-transform", !logSections.viewers && "-rotate-90")} />
            </button>
            {logSections.viewers ? <div className="px-3 pb-3">
              <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-sm">
                <span className="text-xs font-medium uppercase tracking-wide text-slate-400">Имя пользователя</span>
                <span className="text-xs font-medium uppercase tracking-wide text-slate-400">Причина</span>
                {viewers.map((viewer) => <FragmentRow key={viewer.id} userId={viewer.id} profilesById={profilesById} name={viewer.id === currentUserId ? `Вы (${viewer.name})` : viewer.name} reason={{ owner: "Владелец", manager: "Менеджер", admin: "Администратор", member: "Участник" }[viewer.role] ?? "Участник"} />)}
                {viewers.length === 0 ? <span className="col-span-2 text-sm text-slate-400">Участники проекта</span> : null}
              </div>
            </div> : null}
          </div>
        </> : null}
        <div className="rounded-xl border border-slate-200 bg-white/90 shadow-sm">
          <button type="button" aria-expanded={logSections.log} onClick={() => setLogSections((current) => ({ ...current, log: !current.log }))} className="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left text-sm font-semibold text-slate-800">
            Лог событий{target?.kind === "task" ? " по задаче" : ""}
            <ChevronDown className={cn("size-4 text-slate-400 transition-transform", !logSections.log && "-rotate-90")} />
          </button>
          {logSections.log ? <div className="px-3 pb-3">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <select aria-label="Фильтр по действиям" value={logFilter} onChange={(event) => setLogFilter(event.target.value)} className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700">
                <option value="all">Все действия</option>
                {Array.from(new Set([...(logFilter !== "all" ? [logFilter] : []), ...logEvents.map((event) => event.action)])).map((action) => <option key={action} value={action}>{{ create: "Создание", move: "Перенос", archive: "Архивация", restore: "Восстановление", rename: "Переименование", priority: "Приоритет", responsible: "Ответственный", deadline: "Дедлайн", assignees: "Исполнители", roles: "Роли", link: "Ссылки", unlink: "Удаление ссылки", complete: "Выполнение", reopen: "Возврат в работу", pin: "Закрепление", unpin: "Открепление", comment: "Комментарии", project_create: "Создание проекта", project_delete: "Удаление проекта" }[action] ?? action}</option>)}
              </select>
              <input type="date" aria-label="С даты" title="С даты" value={logDateFrom} onChange={(event) => setLogDateFrom(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-xs text-slate-700" />
              <span className="text-xs text-slate-400">—</span>
              <input type="date" aria-label="По дату" title="По дату" value={logDateTo} onChange={(event) => setLogDateTo(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-xs text-slate-700" />
              {(logDateFrom || logDateTo) ? <button type="button" aria-label="Сбросить даты" title="Сбросить даты" onClick={() => { setLogDateFrom(""); setLogDateTo(""); }} className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="size-3.5" /></button> : null}
            </div>
            {(() => {
              const filtered = logEvents.filter((event) => logFilter === "all" || event.action === logFilter);
              if (!filtered.length) return <p className="py-6 text-center text-sm text-slate-500">Событий пока нет.</p>;
              const groups = new Map<string, typeof filtered>();
              for (const event of filtered) {
                const day = new Date(event.created_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
                const list = groups.get(day) ?? [];
                list.push(event);
                groups.set(day, list);
              }
              return Array.from(groups.entries()).map(([day, events]) => <div key={day} className="mb-2">
                <p className="mb-1 mt-2 text-center text-xs font-medium text-slate-400">{day}</p>
                <div className="space-y-1.5">
                  {events.map((event) => <div key={event.id} className="rounded-lg border border-slate-100 bg-white px-3 py-2 text-sm shadow-sm">
                    {(event as { actor_deleted?: boolean }).actor_deleted ? <span className="mr-1 inline-grid size-5 place-items-center rounded-full border border-white bg-slate-400 align-[-4px] text-[8px] font-semibold text-white opacity-70 shadow-sm" title={`${event.actor} — пользователь удалён`}>{initials(event.actor, null) || "?"}</span> : event.actor_id ? <span className="mr-1 inline-flex align-[-4px]"><AssigneeAvatar userId={event.actor_id} profile={profilesById.get(event.actor_id)} className="size-5 text-[8px]" /></span> : null}
                    <span className="font-medium text-slate-800">{(event as { actor_deleted?: boolean }).actor_deleted ? "Удалённый участник" : event.own ? "Вы" : event.actor || "Участник"}</span>{" "}
                    <span className="text-slate-600">{event.detail || event.action}</span>
                    <span className="mt-0.5 block text-xs text-slate-400">{new Date(event.created_at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>)}
                </div>
              </div>);
            })()}
          </div> : null}
        </div>
      </div> : null}
      <form onSubmit={send} className={cn("border-t border-slate-200 p-4", panelTab !== "messages" && "hidden")}>
        {notice && <p className="mb-2 rounded bg-slate-100 px-2 py-1 text-xs text-slate-700">{notice}</p>}
        {error && <p role="alert" className="mb-2 rounded bg-red-50 px-2 py-1 text-xs text-red-700">{error}</p>}
        {attachments.length > 0 && <div className="mb-2 flex flex-wrap gap-1">{attachments.map((file, index) => <span key={`${file.name}-${index}`} className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs"><FileIcon className="size-3" />{file.name}<button type="button" aria-label={`Удалить файл ${file.name}`} onClick={() => setAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X className="size-3" /></button></span>)}</div>}
        {replyTarget && <div className="mb-2 flex items-start gap-2 rounded-lg border-l-2 border-blue-500 bg-blue-50 px-3 py-2 text-xs text-slate-600"><Reply className="mt-0.5 size-3.5 shrink-0" /><div className="min-w-0 flex-1"><p className="font-medium text-blue-700">Ответ: {profilesById.get(replyTarget.user_id)?.full_name || profilesById.get(replyTarget.user_id)?.email || "Участник"}</p><p className="line-clamp-2 whitespace-pre-wrap">{visiblePlainText(replyTarget.content)}</p></div><button type="button" aria-label="Отменить ответ" onClick={() => setReplyTarget(null)} className="cursor-pointer rounded p-0.5 hover:bg-blue-100"><X className="size-3.5" /></button></div>}
        {formattingOpen && <div className="mb-2 flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
          <button type="button" aria-label="Жирный" title="Жирный" onClick={() => format("bold")} className="cursor-pointer rounded p-1.5 hover:bg-white"><Bold className="size-4" /></button>
          <button type="button" aria-label="Курсив" title="Курсив" onClick={() => format("italic")} className="cursor-pointer rounded p-1.5 hover:bg-white"><Italic className="size-4" /></button>
          <button type="button" aria-label="Зачёркнутый" title="Зачёркнутый" onClick={() => format("strikeThrough")} className="cursor-pointer rounded p-1.5 hover:bg-white"><Strikethrough className="size-4" /></button>
          <button type="button" aria-label="Подчёркнутый" title="Подчёркнутый" onClick={() => format("underline")} className="cursor-pointer rounded p-1.5 hover:bg-white"><Underline className="size-4" /></button>
          <button type="button" aria-label="Добавить ссылку" title="Добавить ссылку" onClick={openLinkDialog} className="cursor-pointer rounded p-1.5 hover:bg-white"><Link2 className="size-4" /></button>
          <button type="button" aria-label="Маркированный список" title="Маркированный список" onClick={makeList} className="cursor-pointer rounded p-1.5 hover:bg-white"><List className="size-4" /></button>
        </div>}
        {linkOpen && <div className="relative mb-2 space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-2 pr-9"><button type="button" aria-label="Закрыть панель ссылки" title="Закрыть" onClick={() => setLinkOpen(false)} className="absolute right-1.5 top-1.5 cursor-pointer rounded p-1 text-slate-500 hover:bg-blue-100 hover:text-slate-900"><X className="size-3.5" /></button>
          <input value={linkText} onChange={(event) => setLinkText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); addLink(); } }} placeholder="Отображаемый текст" className="h-8 w-full rounded border border-slate-200 px-2 text-sm" />
          <div className="flex gap-2"><input value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); addLink(); } }} placeholder="Ссылка URL" className="h-8 min-w-0 flex-1 rounded border border-slate-200 px-2 text-sm" /><button type="button" onClick={addLink} className="shrink-0 cursor-pointer rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white">Вставить</button></div>
        </div>}
        <div className="flex items-end rounded-xl border border-slate-200 bg-white focus-within:ring-2 focus-within:ring-slate-300" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void addFiles(event.dataTransfer.files); }}>
          <button type="button" aria-label="Форматирование текста" title="Форматирование текста" onClick={() => setFormattingOpen((current) => !current)} className={cn("m-1 rounded p-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100", formattingOpen && "bg-blue-50 text-blue-700")}>Aa</button>
          <div className="relative">
            <button type="button" aria-label="Смайлики" title="Смайлики" onClick={() => setEmojiOpen((current) => !current)} className="m-1 cursor-pointer rounded p-1.5 text-slate-500 hover:bg-slate-100"><Smile className="size-4" /></button>
            {emojiOpen && <div className="absolute bottom-9 left-0 z-10 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
              <input autoFocus value={emojiQuery} onChange={(event) => setEmojiQuery(event.target.value)} placeholder="Поиск смайлика" onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} className="mb-2 h-8 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-blue-400" />
              <div className="max-h-72 overflow-y-auto pr-1">{visibleEmojiGroups.map((group) => <div key={group.id} className="mb-2"><p className="sticky top-0 bg-white py-1 text-xs font-semibold text-slate-500">{group.label}</p><div className="grid grid-cols-8 gap-0.5">{group.items.map((item) => <button key={`${group.id}-${item.emoji}`} type="button" title={item.name} className="cursor-pointer rounded p-1 text-xl leading-none hover:bg-slate-100" onClick={() => insertEmoji(item.emoji)}>{item.emoji}</button>)}</div></div>)}{query && !visibleEmojiGroups[0]?.items.length ? <p className="py-6 text-center text-sm text-slate-500">Смайлики не найдены</p> : null}</div>
            </div>}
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
      {forwardMessage ? <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/30 p-4" onClick={() => setForwardMessage(null)}><div className="w-full max-w-sm rounded-xl bg-white p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}><h3 className="mb-3 font-semibold">Переслать сообщение</h3><select value={forwardTarget} onChange={(event) => setForwardTarget(event.target.value)} className="mb-3 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm"><option value="">Выберите чат</option>{forwardTargets.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select><div className="flex justify-end gap-2"><button type="button" onClick={() => setForwardMessage(null)} className="cursor-pointer rounded-lg px-3 py-2 text-sm hover:bg-slate-100">Отмена</button><button type="button" disabled={!forwardTarget} onClick={() => void forwardSelected()} className="cursor-pointer rounded-lg bg-blue-600 px-3 py-2 text-sm text-white disabled:opacity-50">Переслать</button></div></div></div> : null}
      {taskMessage ? <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/30 p-4" onClick={() => setTaskMessage(null)}><div className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-xl bg-white p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}><h3 className="mb-2 font-semibold">Создать задачу</h3><p className="mb-3 text-xs text-slate-500">Задача будет создана на доске «{localProjectName ?? "текущий проект"}». Сообщение и вложения будут явно скопированы в чат этой задачи.</p><input autoFocus value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="Название новой задачи" className="mb-3 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm" />
        {requiredStickerGroups.map(([group, options]) => <label key={group} className="mb-3 block text-xs font-medium text-slate-700">{group} <span className="text-red-700">*</span><select value={taskStickerSelection[group] ?? ""} onChange={(event) => setTaskStickerSelection((current) => ({ ...current, [group]: event.target.value }))} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal"><option value="">Выберите состояние</option>{options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>)}
        {requiredSystemGroups.map((group) => {
          const systemGroup = cardStickerGroups.find((item) => item.id === group);
          return <label key={group} className="mb-3 block text-xs font-medium text-slate-700">{systemRequirementLabels[group]} <span className="text-red-700">*</span>{group === "deadline" ? <input type="date" max="9999-12-31" value={taskSystemSelection.deadline ?? ""} onChange={(event) => setTaskSystemSelection((current) => ({ ...current, deadline: event.target.value }))} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" /> : <select value={taskSystemSelection[group] ?? ""} onChange={(event) => setTaskSystemSelection((current) => ({ ...current, [group]: event.target.value }))} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal"><option value="">Выберите состояние</option>{systemGroup?.options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select>}</label>;
        })}
        {taskError ? <p role="alert" className="mb-3 rounded bg-red-50 px-2 py-1 text-xs text-red-700">{taskError}</p> : null}
        <div className="flex justify-end gap-2"><button type="button" onClick={() => setTaskMessage(null)} className="cursor-pointer rounded-lg px-3 py-2 text-sm hover:bg-slate-100">Отмена</button><button type="button" disabled={!taskTitle.trim() || !defaultTaskColumnId || !requiredTaskSelectionsComplete} onClick={() => void createTaskFromMessage()} className="cursor-pointer rounded-lg bg-blue-600 px-3 py-2 text-sm text-white disabled:opacity-50">Создать</button></div></div></div> : null}
    <ImageLightbox src={previewImage?.src ?? null} alt="Вложение сообщения" downloadName={previewImage?.name} onClose={() => setPreviewImage(null)} />
    </aside>
  );
}
