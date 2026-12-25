"use client";

import { Building2, FolderKanban, ListTodo, MessageSquare, Minus, Pin, Plus, Star, StickyNote, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Project, Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import { alphaColor, readableForeground } from "@/lib/color";

export type ChatTarget =
  | { kind: "company" }
  | { kind: "personal" }
  | { kind: "project"; projectId: string }
  | { kind: "task"; taskId: string; projectId?: string };

type Favorite = { chat_key: string; scope: string; project_id: string | null; task_id: string | null; project_name?: string | null; task_title?: string | null };
type Entry = { key: string; target: ChatTarget; title: string; subtitle: string; section: "group" | "personal" | "task"; icon: typeof Building2; projectId?: string | null; color?: string | null };
type Preview = { author: string; own: boolean; content: string; attachmentCount: number; createdAt: string };
type PinEntry = { messageId: string; chatKey: string; scope: string; projectId: string | null; taskId: string | null; label: string; taskTitle: string | null; projectName: string | null };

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

type TreeNode = {
  entry: Entry;
  pins: PinEntry[];
  children: TreeNode[];
};

export function ChatListPanel({ open, projects, activeProjectId, tasks, activeKey, onSelect, onClose }: {
  open: boolean;
  projects: Project[];
  activeProjectId: string;
  tasks: Task[];
  activeKey?: string | null;
  onSelect: (target: ChatTarget, jumpMessageId?: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("all");
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [previews, setPreviews] = useState<Record<string, Preview>>({});
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [pins, setPins] = useState<PinEntry[]>([]);
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/chats/favorites", { cache: "no-store" })
      .then(async (response) => response.ok ? await response.json() as { favorites?: Favorite[] } : {})
      .then((data) => { if (active) setFavorites(data.favorites ?? []); })
      .catch(() => undefined);
    fetch("/api/chats/pins", { cache: "no-store" })
      .then(async (response) => response.ok ? await response.json() as { pins?: PinEntry[] } : {})
      .then((data) => { if (active) setPins(data.pins ?? []); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [open]);

  const entries = useMemo<Entry[]>(() => {
    const uniqueProjects = Array.from(new Map(projects.map((project) => [project.id, project])).values());
    const baseEntries: Entry[] = [
      { key: "company", target: { kind: "company" }, title: "Общий чат компании", subtitle: "Чат компании", section: "group", icon: Building2, projectId: null },
      ...uniqueProjects.map((project) => ({ key: `project:${project.id}`, target: { kind: "project", projectId: project.id } as ChatTarget, title: `Чат ${project.name}`, subtitle: project.id === activeProjectId ? "Чат текущего проекта" : "Чат проекта", section: "group" as const, icon: FolderKanban, projectId: project.id, color: project.color })),
      { key: "personal", target: { kind: "personal" }, title: "Заметки", subtitle: "Личные заметки для себя", section: "personal", icon: StickyNote, projectId: null },
      ...tasks.filter((task) => !task.archived_at).map((task) => ({ key: `task:${task.id}`, target: { kind: "task", taskId: task.id, projectId: task.project_id ?? activeProjectId } as ChatTarget, title: task.title, subtitle: "Чат задачи", section: "task" as const, icon: ListTodo, projectId: task.project_id ?? activeProjectId, color: task.color })),
    ];
    const keys = new Set(baseEntries.map((entry) => entry.key));
    for (const favorite of favorites) {
      if (favorite.scope === "task" && favorite.task_id && !keys.has(favorite.chat_key)) { keys.add(favorite.chat_key); baseEntries.push({ key: favorite.chat_key, target: { kind: "task", taskId: favorite.task_id, projectId: favorite.project_id ?? undefined }, title: favorite.task_title || "Чат задачи", subtitle: favorite.project_name ? `Чат задачи · ${favorite.project_name}` : "Чат задачи", section: "task", icon: ListTodo, projectId: favorite.project_id }); }
      if (favorite.scope === "project" && favorite.project_id && !keys.has(favorite.chat_key)) { keys.add(favorite.chat_key); baseEntries.push({ key: favorite.chat_key, target: { kind: "project", projectId: favorite.project_id }, title: `Чат ${favorite.project_name ?? "проекта"}`, subtitle: "Чат проекта", section: "group", icon: FolderKanban, projectId: favorite.project_id }); }
    }
    // Синтетические узлы для закреплённых чатов, которых ещё нет в списке
    for (const pin of pins) {
      if (!pin.chatKey || keys.has(pin.chatKey)) continue;
      keys.add(pin.chatKey);
      if (pin.scope === "task" && pin.taskId) baseEntries.push({ key: pin.chatKey, target: { kind: "task", taskId: pin.taskId, projectId: pin.projectId ?? undefined }, title: pin.taskTitle || "Чат задачи", subtitle: pin.projectName ? `Чат задачи · ${pin.projectName}` : "Чат задачи", section: "task", icon: ListTodo, projectId: pin.projectId });
      if (pin.scope === "project" && pin.projectId) baseEntries.push({ key: pin.chatKey, target: { kind: "project", projectId: pin.projectId }, title: `Чат ${pin.projectName ?? "проекта"}`, subtitle: "Чат проекта", section: "group", icon: FolderKanban, projectId: pin.projectId });
    }
    return baseEntries;
  }, [projects, activeProjectId, tasks, favorites, pins]);

  const favoriteKeys = useMemo(() => new Set(favorites.map((favorite) => favorite.chat_key)), [favorites]);

  const passesTab = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const entry of entries) {
      map.set(entry.key, tab === "all" || (tab === "favorites" ? favoriteKeys.has(entry.key) : entry.section === tab));
    }
    return map;
  }, [entries, tab, favoriteKeys]);

  const tree = useMemo(() => {
    const pinsByChat = new Map<string, PinEntry[]>();
    for (const pin of pins) {
      const list = pinsByChat.get(pin.chatKey) ?? [];
      list.push(pin);
      pinsByChat.set(pin.chatKey, list);
    }
    const byKey = new Map(entries.map((entry) => [entry.key, entry]));
    const taskNodes: TreeNode[] = entries.filter((entry) => entry.target.kind === "task").map((entry) => ({ entry, pins: pinsByChat.get(entry.key) ?? [], children: [] }));
    const projectNodes: TreeNode[] = entries.filter((entry) => entry.target.kind === "project").map((entry) => ({
      entry,
      pins: pinsByChat.get(entry.key) ?? [],
      children: taskNodes.filter((node) => node.entry.projectId && node.entry.projectId === entry.projectId),
    }));
    const companyEntry = byKey.get("company");
    const personalEntry = byKey.get("personal");
    const roots: TreeNode[] = [];
    if (companyEntry) roots.push({ entry: companyEntry, pins: pinsByChat.get("company") ?? [], children: projectNodes });
    if (personalEntry) roots.push({ entry: personalEntry, pins: pinsByChat.get("personal") ?? [], children: [] });
    // Задачи без известного проекта — под корнем компании
    const orphanTasks = taskNodes.filter((node) => !projectNodes.some((project) => project.children.includes(node)));
    if (orphanTasks.length && companyEntry) roots[0].children = [...projectNodes, ...orphanTasks.filter((node) => !projectNodes.some((project) => project.children.includes(node)))];
    return roots;
  }, [entries, pins]);

  const activePath = useMemo(() => {
    const path = new Set<string>();
    if (!activeKey) return path;
    function walk(node: TreeNode, trail: string[]): boolean {
      if (node.entry.key === activeKey) {
        for (const key of trail) path.add(key);
        path.add(node.entry.key);
        return true;
      }
      for (const child of node.children) {
        if (walk(child, [...trail, node.entry.key])) return true;
      }
      return false;
    }
    for (const root of tree) {
      if (walk(root, [])) break;
    }
    return path;
  }, [tree, activeKey]);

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
    Promise.all(chunks.map((chunk) => fetch("/api/chats/unread", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys: chunk }) })
      .then(async (response) => response.ok ? await response.json() as { unread?: Record<string, { unread: number }> } : {})
      .then((data) => Object.fromEntries(Object.entries(data.unread ?? {}).map(([key, value]) => [key, value.unread])))
      .catch(() => ({} as Record<string, number>))))
      .then((parts) => { if (active) setUnread(Object.assign({}, ...parts)); });
    return () => { active = false; };
  }, [open, previewKeys]);

  async function toggleFavorite(entry: Entry) {
    const body = { chatKey: entry.key, scope: entry.target.kind, projectId: entry.target.kind === "project" || entry.target.kind === "task" ? entry.target.projectId : undefined, taskId: entry.target.kind === "task" ? entry.target.taskId : undefined };
    const favored = favoriteKeys.has(entry.key);
    const response = await fetch("/api/chats/favorites", { method: favored ? "DELETE" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) return;
    setFavorites((current) => favored ? current.filter((favorite) => favorite.chat_key !== entry.key) : [...current, { chat_key: entry.key, scope: entry.target.kind, project_id: body.projectId ?? null, task_id: body.taskId ?? null }]);
  }

  function toggleCollapse(key: string) {
    setCollapsedKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  function nodeVisible(node: TreeNode): boolean {
    if (passesTab.get(node.entry.key)) return true;
    return node.children.some(nodeVisible);
  }

  const LEVEL = 26;
  const ICON_CENTER = 16;

  function lineVerticals(depth: number, ancestorLast: boolean[], isLast: boolean) {
    if (depth === 0) return null;
    const parts: React.ReactNode[] = [];
    for (let level = 0; level < depth - 1; level += 1) {
      if (!ancestorLast[level]) parts.push(<span key={`v${level}`} className="pointer-events-none absolute bottom-0 top-0 w-px bg-slate-300" style={{ left: level * LEVEL + ICON_CENTER }} />);
    }
    const junctionX = (depth - 1) * LEVEL + ICON_CENTER;
    parts.push(<span key="junc" className="pointer-events-none absolute top-0 h-1/2 w-px bg-slate-300" style={{ left: junctionX }} />);
    if (!isLast) parts.push(<span key="cont" className="pointer-events-none absolute bottom-0 top-1/2 w-px bg-slate-300" style={{ left: junctionX }} />);
    parts.push(<span key="horz" className="pointer-events-none absolute top-1/2 h-px bg-slate-300" style={{ left: junctionX, width: depth * LEVEL + 4 - junctionX }} />);
    return parts;
  }

  function iconStyle(color?: string | null) {
    if (!color) return undefined;
    return { backgroundColor: alphaColor(color, 0.3), color: readableForeground(color) };
  }

  function renderPin(pin: PinEntry, entry: Entry, depth: number, ancestorLast: boolean[], isLast: boolean) {
    return <div key={pin.messageId} className="relative">
      {lineVerticals(depth, ancestorLast, isLast)}
      <button type="button" title={`Перейти к закрепу «${pin.label}» в чате «${entry.title}»`} onClick={() => onSelect(entry.target, pin.messageId)} className="flex w-full cursor-pointer items-center rounded-lg py-1 pr-2 text-left text-xs text-amber-800 hover:bg-amber-50" style={{ paddingLeft: depth * LEVEL }}>
        <span className="flex size-8 shrink-0 items-center justify-center"><Pin className="size-3" /></span>
        <span className="truncate">{pin.label}</span>
      </button>
    </div>;
  }

  function renderNode(node: TreeNode, depth: number, ancestorLast: boolean[], isLast: boolean): React.ReactNode {
    if (!nodeVisible(node)) return null;
    const entry = node.entry;
    const Icon = entry.icon;
    const favored = favoriteKeys.has(entry.key);
    const selfVisible = Boolean(passesTab.get(entry.key));
    const visibleChildren = node.children.filter(nodeVisible);
    const expandable = visibleChildren.length > 0 || node.pins.length > 0;
    const collapsed = collapsedKeys.has(entry.key);
    const isActive = activeKey === entry.key;
    const onActivePath = activePath.has(entry.key);
    return <div key={entry.key}>
      <div className={cn("group relative flex items-center rounded-lg py-0.5 pr-1", !selfVisible && "opacity-60", isActive ? "bg-blue-100" : onActivePath ? "bg-blue-50/80" : "hover:bg-slate-50")}>
        {lineVerticals(depth, ancestorLast, isLast)}
        {!collapsed && expandable && <span className="pointer-events-none absolute bottom-0 top-1/2 w-px bg-slate-300" style={{ left: depth * LEVEL + ICON_CENTER }} />}
        <div className="flex min-w-0 flex-1 items-center" style={{ paddingLeft: depth * LEVEL }}>
          {expandable ? <button type="button" aria-label={collapsed ? "Развернуть ветку" : "Свернуть ветку"} title={collapsed ? "Развернуть ветку" : "Свернуть ветку"} onClick={() => toggleCollapse(entry.key)} className={cn("group/icon relative z-10 my-1 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full", !entry.color && "bg-blue-50 text-blue-700")} style={iconStyle(entry.color)}>
            <Icon className="size-4 group-hover/icon:hidden" />
            {collapsed ? <Plus className="hidden size-4 group-hover/icon:block" /> : <Minus className="hidden size-4 group-hover/icon:block" />}
          </button> : <button type="button" aria-label={`Открыть чат «${entry.title}»`} onClick={() => onSelect(entry.target)} className={cn("relative z-10 my-1 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full", !entry.color && "bg-blue-50 text-blue-700")} style={iconStyle(entry.color)}><Icon className="size-4" /></button>}
          <button type="button" onClick={() => onSelect(entry.target)} className="flex min-w-0 flex-1 items-center rounded-lg px-1 py-1 text-left">
            <span className="ml-1 min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-medium text-slate-900"><span className="truncate">{entry.title}</span>{(unread[entry.key] ?? 0) > 0 && !isActive && <span className="ml-auto inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold leading-none text-white">{unread[entry.key] > 99 ? "99+" : unread[entry.key]}</span>}</span>
              {previews[entry.key] ? <>
                <span className="block truncate text-xs font-medium text-slate-600">{previews[entry.key].own ? "Вы" : previews[entry.key].author}</span>
                <span className="block truncate text-xs text-slate-500">{previewText(previews[entry.key])}</span>
              </> : <span className="block truncate text-xs text-slate-400">{entry.subtitle}</span>}
            </span>
          </button>
          <button type="button" aria-label={favored ? "Убрать из избранного" : "Добавить в избранное"} title={favored ? "Убрать из избранного" : "Добавить в избранное"} onClick={() => void toggleFavorite(entry)} className={cn("rounded-lg p-2 text-slate-400 opacity-100 hover:bg-yellow-50 hover:text-yellow-500 md:opacity-0 md:group-hover:opacity-100", favored && "text-yellow-500 opacity-100")}>
            <Star className="size-4" fill={favored ? "currentColor" : "none"} />
          </button>
        </div>
      </div>
      {!collapsed && (() => {
        const items: React.ReactNode[] = [];
        const total = node.pins.length + visibleChildren.length;
        node.pins.forEach((pin, index) => {
          items.push(renderPin(pin, entry, depth + 1, [...ancestorLast, isLast], index === total - 1));
        });
        visibleChildren.forEach((child, index) => {
          const childIndex = node.pins.length + index;
          items.push(renderNode(child, depth + 1, [...ancestorLast, isLast], childIndex === total - 1));
        });
        return items;
      })()}
    </div>;
  }

  const visibleRoots = tree.filter(nodeVisible);

  return <aside className={cn("fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl transition-[transform,translate,visibility] duration-200", open ? "visible translate-x-0" : "invisible translate-x-full")} aria-hidden={!open}>
    <div className="flex items-center justify-between border-b border-slate-200 p-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><MessageSquare className="size-5" /> Чаты</h2>
      <button type="button" aria-label="Закрыть список чатов" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><X className="size-5" /></button>
    </div>
    <div className="flex gap-1 overflow-x-auto border-b border-slate-200 px-3 py-2">
      {tabs.map(([id, label]) => <button key={id} type="button" onClick={() => setTab(id)} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100", tab === id && "bg-blue-50 text-blue-700")}>{label}</button>)}
    </div>
    <div className="flex-1 overflow-y-auto p-2">
      {visibleRoots.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">{tab === "favorites" ? "В избранном пока пусто." : "Чатов пока нет."}</p> : visibleRoots.map((node, index) => renderNode(node, 0, [], index === visibleRoots.length - 1))}
    </div>
  </aside>;
}
