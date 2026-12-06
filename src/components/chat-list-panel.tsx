"use client";

import { Building2, FolderKanban, ListTodo, MessageSquare, Star, StickyNote, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Project, Task } from "@/lib/types";
import { cn } from "@/lib/utils";

export type ChatTarget =
  | { kind: "company" }
  | { kind: "personal" }
  | { kind: "project"; projectId: string }
  | { kind: "task"; taskId: string; projectId?: string };

type Favorite = { chat_key: string; scope: string; project_id: string | null; task_id: string | null; project_name?: string | null; task_title?: string | null };
type Entry = { key: string; target: ChatTarget; title: string; subtitle: string; section: "group" | "personal" | "task"; icon: typeof Building2 };
type Preview = { author: string; own: boolean; content: string; attachmentCount: number; createdAt: string };

function previewText(preview: Preview) {
  const content = preview.content.trim();
  if (!content && preview.attachmentCount > 0) return "Отправлены файлы";
  const singleLink = content.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
  if (singleLink) return singleLink[1];
  if (/^https?:\/\/\S+$/.test(content)) return content.replace(/^https?:\/\//, "");
  const plain = content
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1")
    .replace(/<\/?u>/g, "")
    .replace(/[*~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (preview.attachmentCount > 0 && !plain) return "Отправлены файлы";
  return plain.length > 90 ? `${plain.slice(0, 90)}…` : plain;
}
const tabs = [
  ["all", "Все"],
  ["group", "Групповые"],
  ["personal", "Личные"],
  ["task", "Чаты задач"],
  ["favorites", "Избранные"],
] as const;

export function chatKeyFor(target: ChatTarget) {
  if (target.kind === "company") return "company";
  if (target.kind === "personal") return "personal";
  if (target.kind === "project") return `project:${target.projectId}`;
  return `task:${target.taskId}`;
}

export function ChatListPanel({ open, projects, activeProjectId, tasks, onSelect, onClose }: {
  open: boolean;
  projects: Project[];
  activeProjectId: string;
  tasks: Task[];
  onSelect: (target: ChatTarget) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("all");
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [previews, setPreviews] = useState<Record<string, Preview>>({});

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/chats/favorites", { cache: "no-store" })
      .then(async (response) => response.ok ? await response.json() as { favorites?: Favorite[] } : {})
      .then((data) => { if (active) setFavorites(data.favorites ?? []); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [open]);

  const entries = useMemo<Entry[]>(() => {
    const uniqueProjects = Array.from(new Map(projects.map((project) => [project.id, project])).values());
    const baseEntries: Entry[] = [
      { key: "company", target: { kind: "company" }, title: "Общий чат компании", subtitle: "Чат компании", section: "group", icon: Building2 },
      ...uniqueProjects.map((project) => ({ key: `project:${project.id}`, target: { kind: "project", projectId: project.id } as ChatTarget, title: `Чат ${project.name}`, subtitle: project.id === activeProjectId ? "Чат текущего проекта" : "Чат проекта", section: "group" as const, icon: FolderKanban })),
      { key: "personal", target: { kind: "personal" }, title: "Заметки", subtitle: "Личные заметки для себя", section: "personal", icon: StickyNote },
      ...tasks.filter((task) => !task.archived_at).map((task) => ({ key: `task:${task.id}`, target: { kind: "task", taskId: task.id, projectId: activeProjectId } as ChatTarget, title: task.title, subtitle: "Чат задачи", section: "task" as const, icon: ListTodo })),
    ];
    const keys = new Set(baseEntries.map((entry) => entry.key));
    for (const favorite of favorites) {
      if (favorite.scope === "task" && favorite.task_id && !keys.has(favorite.chat_key)) baseEntries.push({ key: favorite.chat_key, target: { kind: "task", taskId: favorite.task_id, projectId: favorite.project_id ?? undefined }, title: favorite.task_title || "Чат задачи", subtitle: favorite.project_name ? `Чат задачи · ${favorite.project_name}` : "Чат задачи", section: "task", icon: ListTodo });
      if (favorite.scope === "project" && favorite.project_id && !keys.has(favorite.chat_key)) baseEntries.push({ key: favorite.chat_key, target: { kind: "project", projectId: favorite.project_id }, title: `Чат ${favorite.project_name ?? "проекта"}`, subtitle: "Чат проекта", section: "group", icon: FolderKanban });
    }
    return baseEntries;
  }, [projects, activeProjectId, tasks, favorites]);

  const favoriteKeys = useMemo(() => new Set(favorites.map((favorite) => favorite.chat_key)), [favorites]);
  const visible = entries.filter((entry) => tab === "all" || (tab === "favorites" ? favoriteKeys.has(entry.key) : entry.section === tab));

  const previewKeys = useMemo(() => entries.map((entry) => entry.key).join("|"), [entries]);
  useEffect(() => {
    if (!open || !previewKeys) return;
    let active = true;
    const keys = previewKeys.split("|");
    const chunks = Array.from({ length: Math.ceil(keys.length / 100) }, (_, index) => keys.slice(index * 100, index * 100 + 100));
    Promise.all(chunks.map((chunk) => fetch("/api/chats/previews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys: chunk }) })
      .then(async (response) => response.ok ? await response.json() as { previews?: Record<string, Preview> } : {})
      .then((data) => data.previews ?? {})
      .catch(() => ({} as Record<string, Preview>))))
      .then((parts) => { if (active) setPreviews(Object.assign({}, ...parts)); });
    return () => { active = false; };
  }, [open, previewKeys]);

  async function toggleFavorite(entry: Entry) {
    const body = { chatKey: entry.key, scope: entry.target.kind, projectId: entry.target.kind === "project" || entry.target.kind === "task" ? entry.target.projectId : undefined, taskId: entry.target.kind === "task" ? entry.target.taskId : undefined };
    const favored = favoriteKeys.has(entry.key);
    const response = await fetch("/api/chats/favorites", { method: favored ? "DELETE" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) return;
    setFavorites((current) => favored ? current.filter((favorite) => favorite.chat_key !== entry.key) : [...current, { chat_key: entry.key, scope: entry.target.kind, project_id: body.projectId ?? null, task_id: body.taskId ?? null }]);
  }

  return <aside className={cn("fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl transition-[transform,translate,visibility] duration-200", open ? "visible translate-x-0" : "invisible translate-x-full")} aria-hidden={!open}>
    <div className="flex items-center justify-between border-b border-slate-200 p-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><MessageSquare className="size-5" /> Чаты</h2>
      <button type="button" aria-label="Закрыть список чатов" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><X className="size-5" /></button>
    </div>
    <div className="flex gap-1 overflow-x-auto border-b border-slate-200 px-3 py-2">
      {tabs.map(([id, label]) => <button key={id} type="button" onClick={() => setTab(id)} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100", tab === id && "bg-blue-50 text-blue-700")}>{label}</button>)}
    </div>
    <div className="flex-1 overflow-y-auto p-2">
      {visible.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">{tab === "favorites" ? "В избранном пока пусто." : "Чатов пока нет."}</p> : visible.map((entry) => {
        const Icon = entry.icon;
        const favored = favoriteKeys.has(entry.key);
        return <div key={entry.key} className="group flex items-center gap-1 rounded-xl px-2 py-1 hover:bg-slate-50">
          <button type="button" onClick={() => onSelect(entry.target)} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1 py-2 text-left">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700"><Icon className="size-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-slate-900">{entry.title}</span>
              {previews[entry.key] ? <>
                <span className="block truncate text-xs font-medium text-slate-600">{previews[entry.key].own ? "Вы" : previews[entry.key].author}</span>
                <span className="block truncate text-xs text-slate-500">{previewText(previews[entry.key])}</span>
              </> : <span className="block truncate text-xs text-slate-400">{entry.subtitle}</span>}
            </span>
          </button>
          <button type="button" aria-label={favored ? "Убрать из избранного" : "Добавить в избранное"} title={favored ? "Убрать из избранного" : "Добавить в избранное"} onClick={() => void toggleFavorite(entry)} className={cn("rounded-lg p-2 text-slate-400 opacity-100 hover:bg-yellow-50 hover:text-yellow-500 md:opacity-0 md:group-hover:opacity-100", favored && "text-yellow-500 opacity-100")}>
            <Star className="size-4" fill={favored ? "currentColor" : "none"} />
          </button>
        </div>;
      })}
    </div>
  </aside>;
}
