"use client";

import * as Popover from "@radix-ui/react-popover";
import { DragEvent, FormEvent, Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOnlineUsers } from "@/lib/presence";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, Archive, ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Copy, ImagePlus, Link2, Loader2, MessageSquare, MoreVertical, Pencil, Plus, RotateCcw, Settings, Trash2, UserPlus, ZoomIn } from "lucide-react";
import { ChatListPanel, chatKeyFor, type ChatTarget } from "@/components/chat-list-panel";
import { ChatPanel } from "@/components/chat-panel";
import { BoardStickerPanel, type BackgroundResult } from "@/components/board-sticker-panel";
import { TaskTimelineButton } from "@/components/task-timeline";
import { DeadlinePanel } from "@/components/deadline-picker";
import { AppShell } from "@/components/layout/app-shell";
import { ImageLightbox } from "@/components/image-lightbox";
import { LoadingScreen } from "@/components/loading-screen";
import { StickerChip, StickerIcon, StickerIconPicker } from "@/components/sticker-icon";
import { AssigneeAvatar, TaskStickerControls, type CardStickerGroup } from "@/components/task-sticker-controls";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { alphaColor, counterpartyColorRows, readableForeground, softBackground, yougileColorRows } from "@/lib/color";
import { normalizeGeneralSettings } from "@/lib/board-settings";
import { deadlineOverlaps, formatDeadline, taskDeadline, type DateRange, type DeadlineValue } from "@/lib/deadlines";
import { useRequireAuth } from "@/lib/use-auth";
import { activeStickerFilters, buildStickerFilters, groupStickers, stickerColors, systemFilterNames } from "@/lib/sticker-filters";
import { cn, initials } from "@/lib/utils";
import { priorityLabels, type BoardColumn, type Priority, type ProjectRole, type Profile, type Project, type ProjectMember, type BoardGeneralSettings, type Task, type TaskComment, type TaskTemplate, type TaskTransferRule, type Sticker, type StickerAutomation, type SystemStickerAutomation, type SystemStickerGroup, type CustomsDeclaration, normalizeCustomsDeclarations } from "@/lib/types";

type StickerEdit = { sticker?: Sticker; groupName?: string };
type StickerEditor = StickerEdit | { settingsGroup: string; trigger: HTMLButtonElement | null };
type TaskCreationValues = { stickerIds: string[]; assigneeId?: string; priority?: Priority; deadline?: DeadlineValue; templateId?: string };

function taskAssigneeIds(task: Task) {
  return task.assignee_ids ?? (task.assignee_id ? [task.assignee_id] : []);
}

function sameIds(left: string[], right: string[]) {
  return left.length === right.length && new Set(left).size === left.length && left.every((id) => right.includes(id));
}

async function apiJson<T = Record<string, unknown>>(response: Response, fallback: string): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? fallback);
  return data as T;
}

function InlineRenameInput({ initialValue, label, onSave, onClose, className }: {
  initialValue: string;
  label: string;
  onSave: (value: string) => void;
  onClose: () => void;
  className?: string;
}) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const finished = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    return () => window.clearTimeout(timer);
  }, []);

  function finish(save: boolean) {
    if (finished.current) return;
    finished.current = true;
    const nextValue = value.trim();
    if (save && nextValue && nextValue !== initialValue) onSave(nextValue);
    onClose();
  }

  return (
    <textarea
      ref={(el) => {
        inputRef.current = el as unknown as HTMLInputElement;
        if (el) {
          el.style.height = "auto";
          el.style.height = `${el.scrollHeight}px`;
        }
      }}
      autoFocus
      aria-label={label}
      rows={1}
      value={value}
      onChange={(event) => {
        setValue(event.target.value);
        event.target.style.height = "auto";
        event.target.style.height = `${event.target.scrollHeight}px`;
      }}
      onBlur={() => finish(true)}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          finish(true);
        }
        if (event.key === "Escape") finish(false);
      }}
      className={`min-w-0 flex-1 resize-none overflow-hidden rounded-md border border-slate-200 px-1 py-0.5 text-sm outline-none focus:border-blue-400 ${className ?? ""}`}
    />
  );
}

export default function ProjectBoardPage() {
  const onlineUsers = useOnlineUsers();
  const [projectNameDraft, setProjectNameDraft] = useState("");
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkedTaskParam = searchParams.get("task");
  const projectId = params.id;
  const { user, loading } = useRequireAuth();
  const [project, setProject] = useState<Project | null>(null);
  const [columns, setColumns] = useState<BoardColumn[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newColumnTitle, setNewColumnTitle] = useState("");
  const [renamingColumnId, setRenamingColumnId] = useState<string | null>(null);
  const [renamingTaskId, setRenamingTaskId] = useState<string | null>(null);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [invitePosition, setInvitePosition] = useState("");
  const [inviteDepartment, setInviteDepartment] = useState("");
  const [inviteHrRole, setInviteHrRole] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [inviteProjects, setInviteProjects] = useState<{ id: string; name: string; membership_role?: string }[]>([]);
  const [inviteProjectIds, setInviteProjectIds] = useState<string[]>([]);
  const [pendingInvites, setPendingInvites] = useState<{ email: string; position: string; department: string; hrRole: string; extraProjectIds: string[] }[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [realtimeTick, setRealtimeTick] = useState(0);
  const openedLinkedTask = useRef<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const coverTaskRef = useRef<string | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [stickerSelection, setStickerSelection] = useState<string[]>([]);
  const [deadlineRange, setDeadlineRange] = useState<DateRange | null>(null);
  const [stickerAutomations, setStickerAutomations] = useState<StickerAutomation[]>([]);
  const [systemStickerAutomations, setSystemStickerAutomations] = useState<SystemStickerAutomation[]>([]);
  const [hiddenStickerFilters, setHiddenStickerFilters] = useState<string[]>([]);
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [transferRules, setTransferRules] = useState<TaskTransferRule[]>([]);
  const [stickerEditor, setStickerEditor] = useState<StickerEditor | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [openArchiveColumns, setOpenArchiveColumns] = useState<Set<string>>(new Set());
  function toggleArchiveColumn(columnId: string) {
    setOpenArchiveColumns((current) => {
      const next = new Set(current);
      if (next.has(columnId)) next.delete(columnId); else next.add(columnId);
      return next;
    });
  }
  const [movingTask, setMovingTask] = useState<Task | null>(null);
  const [membersOpen, setMembersOpen] = useState(false);
  const [chatTarget, setChatTarget] = useState<ChatTarget | null>(null);
  const [chatJumpMessageId, setChatJumpMessageId] = useState<string | null>(null);
  const [lastChatTarget, setLastChatTarget] = useState<ChatTarget | null>(null);
  const [chatListOpen, setChatListOpen] = useState(false);
  const [chatProjects, setChatProjects] = useState<Project[]>([]);
  const [dropIndicator, setDropIndicator] = useState<{ columnId: string; beforeTaskId: string | null } | null>(null);

  const profilesById = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);
  const stickerGroups = useMemo(() => groupStickers(stickers), [stickers]);
  const automationsByGroup = useMemo(() => new Map(stickerAutomations.map((rule) => [rule.groupName, rule])), [stickerAutomations]);
  const requiredStickerGroups = useMemo(() => Array.from(stickerGroups).filter(([name]) => {
    const rule = automationsByGroup.get(name);
    return rule?.requireOnCreate && !rule.defaultStickerId;
  }), [stickerGroups, automationsByGroup]);
  const stickerFilters = useMemo(() => buildStickerFilters(stickers, profiles), [stickers, profiles]);
  const systemAutomationsByGroup = useMemo(() => new Map(systemStickerAutomations.map((rule) => [rule.group, rule])), [systemStickerAutomations]);
  const requiredSystemGroups = useMemo(() => systemStickerAutomations.filter((rule) => rule.requireOnCreate && (
    rule.defaultValue === null || (rule.group === "assignee" && rule.defaultValue !== "creator" && !profilesById.has(rule.defaultValue))
  )).map((rule) => rule.group), [systemStickerAutomations, profilesById]);
  const cardStickerGroups = useMemo<CardStickerGroup[]>(() => stickerFilters.filter((filter) => filter.id !== "deadline").map((filter) => ({
    id: filter.id,
    name: filter.name,
    groupName: filter.groupName,
    options: filter.options.filter((option) => option.id !== "assignee:none" && option.id !== "priority:none").map((option, position) => option.sticker ?? {
      id: option.id,
      project_id: projectId,
      name: option.label,
      color: option.color ?? "#e0f2fe",
      icon: filter.id === "assignee" ? "users" : filter.id === "priority" ? "chart" : "flag",
      group_name: filter.name,
      position,
    }),
  })), [stickerFilters, projectId]);
  const visibleTasks = useMemo(() => {
    const active = activeStickerFilters(stickerFilters, hiddenStickerFilters, stickerSelection);
    const range = hiddenStickerFilters.includes("deadline") ? null : deadlineRange;
    if (!active.length && !range) return tasks;
    return tasks.filter((task) =>
      (!range || deadlineOverlaps({ start: task.due_start_date, end: task.due_date }, range)) &&
      active.every((filter) => filter.options.some((option) => option.matches(task)))
    );
  }, [tasks, stickerFilters, hiddenStickerFilters, stickerSelection, deadlineRange]);
  const archivedTasks = useMemo(() => tasks.filter((task) => task.archived_at), [tasks]);
  if (chatTarget && chatTarget !== lastChatTarget) setLastChatTarget(chatTarget);
  const renderedChatTarget = chatTarget ?? lastChatTarget;
  const chatTask = renderedChatTarget?.kind === "task" ? tasks.find((task) => task.id === renderedChatTarget.taskId) ?? null : null;

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch("/api/projects", { cache: "no-store" })
      .then(async (response) => response.ok ? await response.json() as { projects?: Project[] } : {})
      .then((data) => { if (active) setChatProjects(data.projects ?? []); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [user]);

  const loadBoard = useCallback(async () => {
    if (!user || !projectId) return;
    try {
      const response = await fetch(`/api/projects/${projectId}`, { cache: "no-store" });
      const data = await apiJson<{
        project: Project;
        columns: BoardColumn[];
        tasks: Task[];
        members: ProjectMember[];
        profiles: Profile[];
        stickers: Sticker[];
        hiddenStickerFilters: string[];
        stickerAutomations: StickerAutomation[];
        systemStickerAutomations: SystemStickerAutomation[];
        templates: TaskTemplate[];
        transferRules: TaskTransferRule[];
      }>(response, "Не удалось загрузить проект");
      setProject(data.project);
      setColumns(data.columns ?? []);
      setTasks(data.tasks ?? []);
      setMembers(data.members ?? []);
      setProfiles(data.profiles ?? []);
      setStickers(data.stickers ?? []);
      setHiddenStickerFilters(data.hiddenStickerFilters ?? []);
      setStickerAutomations(data.stickerAutomations ?? []);
      setSystemStickerAutomations(data.systemStickerAutomations ?? []);
      setTemplates(data.templates ?? []);
      setTransferRules(data.transferRules ?? []);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Не удалось загрузить проект");
    } finally {
      setDataLoading(false);
    }
  }, [user, projectId, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- начальная загрузка данных с сервера
    if (user) void loadBoard();
  }, [user, loadBoard]);

  useEffect(() => {
    if (!linkedTaskParam) {
      openedLinkedTask.current = null;
      return;
    }
    if (dataLoading || openedLinkedTask.current === linkedTaskParam) return;
    const linkedTask = tasks.find((task) => task.id === linkedTaskParam);
    if (linkedTask) {
      openedLinkedTask.current = linkedTaskParam;
      setSelectedTask(linkedTask);
      return;
    }
    openedLinkedTask.current = linkedTaskParam;
    void fetch(`/api/tasks/${linkedTaskParam}`, { cache: "no-store" })
      .then(async (taskResponse) => {
        if (!taskResponse.ok) return;
        const taskData = await taskResponse.json() as { task?: Task };
        if (taskData.task && taskData.task.project_id !== projectId) {
          router.replace(`/projects/${taskData.task.project_id}?task=${linkedTaskParam}`);
        }
      })
      .catch(() => undefined);
  }, [linkedTaskParam, tasks, dataLoading, projectId, router]);

  useEffect(() => {
    if (!user || !projectId) return;
    const source = new EventSource(`/api/projects/${projectId}/events`);
    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as { type?: string };
        if (payload.type === "ping" || payload.type === "connected") return;
        setRealtimeTick((tick) => tick + 1);
        void loadBoard();
      } catch {
        void loadBoard();
      }
    };
    return () => source.close();
  }, [user, projectId, loadBoard]);

  async function addColumn(event: FormEvent) {
    event.preventDefault();
    const title = newColumnTitle.trim();
    if (!title) return;
    setNewColumnTitle("");
    try {
      const response = await fetch(`/api/projects/${projectId}/columns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const data = await apiJson<{ column: BoardColumn }>(response, "Не удалось создать колонку");
      setColumns((current) => [...current, data.column]);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось создать колонку");
    }
  }

  const generalSettings = useMemo(() => normalizeGeneralSettings(project?.general_settings), [project?.general_settings]);

  async function saveGeneralSettings(patch: Partial<{
    moveCompletedEnabled: boolean;
    moveCompletedColumnId: string | null;
    completeOnMoveEnabled: boolean;
    completeOnMoveColumnIds: string[];
    archiveCompleted: boolean;
    showColumnTaskCount: boolean;
    showCommentCount: boolean;
    showTaskId: boolean;
  }>) {
    if (!projectId) return;
    const response = await fetch(`/api/projects/${projectId}/general-settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await apiJson<{ generalSettings: BoardGeneralSettings }>(response, "Не удалось сохранить настройки доски");
    setProject((current) => current ? { ...current, general_settings: data.generalSettings } : current);
  }


  async function savePinLabelOptions(pinLabelOptions: string[]) {
    const response = await fetch(`/api/projects/${projectId}/directories`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinLabelOptions }),
    });
    const data = await apiJson<{ pinLabelOptions: string[] }>(response, "Не удалось сохранить справочники доски");
    setProject((current) => current ? { ...current, pin_label_options: data.pinLabelOptions } : current);
  }

  async function saveCustomLists(customLists: { id: string; name: string; items: string[] }[]) {
    const response = await fetch(`/api/projects/${projectId}/directories`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customLists }),
    });
    const data = await apiJson<{ customLists: { id: string; name: string; items: string[] }[] }>(response, "Не удалось сохранить перечни доски");
    setProject((current) => current ? { ...current, custom_lists: data.customLists } : current);
  }

  async function saveBoardBackground(url: string | null, forAll: boolean) {
    if (!projectId) return;
    const response = await fetch(`/api/projects/${projectId}/appearance`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, forAll }),
    });
    const data = await apiJson<{ backgroundUrl: string | null }>(response, "Не удалось сохранить фон доски");
    setProject((current) => current ? { ...current, background_url: data.backgroundUrl } : current);
  }

  async function searchBoardBackgrounds(query: string) {
    const response = await fetch(`/api/projects/${projectId}/background-search?q=${encodeURIComponent(query)}`, { cache: "no-store" });
    const data = await apiJson<{ results: BackgroundResult[] }>(response, "Не удалось найти фоны");
    return data.results;
  }

  async function updateColumn(column: BoardColumn, patch: { title?: string; color?: string }) {
    try {
      const response = await fetch(`/api/columns/${column.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await apiJson<{ column: BoardColumn }>(response, "Не удалось обновить колонку");
      setColumns((current) => current.map((item) => item.id === column.id ? data.column : item));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось обновить колонку");
    }
  }

  async function updateTask(taskId: string, patch: { title?: string; color?: string; completed?: boolean; archived?: boolean; coverUrl?: string | null }) {
    try {
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await apiJson<{ task: Task }>(response, "Не удалось обновить задачу");
      setTasks((current) => current.map((item) => item.id === taskId ? data.task : item));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось обновить задачу");
    }
  }

  async function patchTaskSticker(taskId: string, patch: { deadline: DeadlineValue } | { assigneeIds: string[] } | { priority: Priority | null } | { customsDeclarations: CustomsDeclaration[]; customsDeclarationsBase: CustomsDeclaration[] } | { columnTimeHidden: boolean } | { customerName: string | null } | { contractId: string | null }) {
    const response = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const { task } = await apiJson<{ task: Task }>(response, "Не удалось обновить стикер");
    const updated = "deadline" in patch ? {
      due_start_date: task.due_start_date, due_date: task.due_date, due_time: task.due_time,
      due_start_time: task.due_start_time, due_time_zone: task.due_time_zone, reminder_minutes: task.reminder_minutes,
    } : "assigneeIds" in patch ? { assignee_id: task.assignee_id, assignee_ids: task.assignee_ids } : "customsDeclarations" in patch ? { customs_declaration: task.customs_declaration } : "customerName" in patch ? { customer_name: task.customer_name } : "contractId" in patch ? { contract_id: task.contract_id, contract_number: task.contract_number, contract_date: task.contract_date } : { priority: task.priority };
    setTasks((current) => current.map((item) => item.id === taskId ? { ...item, ...updated } : item));
  }

  async function copyTaskLink(taskId: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/projects/${projectId}?task=${taskId}`);
      setNotice("Ссылка на задачу скопирована.");
    } catch {
      setError("Не удалось скопировать ссылку автоматически.");
    }
  }

  async function duplicateTask(taskId: string) {
    try {
      const response = await fetch(`/api/tasks/${taskId}/duplicate`, { method: "POST" });
      const data = await apiJson<{ task: Task }>(response, "Не удалось дублировать задачу");
      setTasks((current) => [...current, data.task]);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось дублировать задачу");
    }
  }

  async function reorderTask(taskId: string, targetColumn: BoardColumn, beforeTaskId?: string | null) {
    const task = tasks.find((item) => item.id === taskId);
    if (!task || beforeTaskId === taskId) return;
    const ordered = tasks
      .filter((item) => item.column_id === targetColumn.id && item.id !== taskId && !item.archived_at)
      .sort((a, b) => a.position - b.position)
      .map((item) => item.id);
    const beforeIndex = beforeTaskId ? ordered.indexOf(beforeTaskId) : -1;
    ordered.splice(beforeIndex >= 0 ? beforeIndex : ordered.length, 0, taskId);
    const previousTasks = tasks;
    setTasks((current) => current.map((item) => {
      const index = ordered.indexOf(item.id);
      return index >= 0 ? { ...item, column_id: targetColumn.id, position: index } : item;
    }));
    try {
      const response = await fetch(`/api/projects/${projectId}/reorder-tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId, columnId: targetColumn.id, beforeTaskId: beforeTaskId ?? null }),
      });
      await apiJson(response, "Не удалось изменить порядок задач");
    } catch (actionError) {
      setTasks(previousTasks);
      setError(actionError instanceof Error ? actionError.message : "Не удалось изменить порядок задач");
    }
  }

  async function duplicateColumn(column: BoardColumn) {
    try {
      const response = await fetch(`/api/columns/${column.id}/duplicate`, { method: "POST" });
      const data = await apiJson<{ column: BoardColumn; tasks: Task[] }>(response, "Не удалось дублировать колонку");
      setColumns((current) => [...current, data.column]);
      setTasks((current) => [...current, ...data.tasks]);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось дублировать колонку");
    }
  }

  async function moveColumn(column: BoardColumn, direction: -1 | 1) {
    const ordered = [...columns].sort((a, b) => a.position - b.position);
    const index = ordered.findIndex((item) => item.id === column.id);
    const targetIndex = index + direction;
    if (index < 0 || !ordered[targetIndex]) return;
    const previousColumns = columns;
    [ordered[index], ordered[targetIndex]] = [ordered[targetIndex], ordered[index]];
    const normalized = ordered.map((item, position) => ({ ...item, position }));
    setColumns(normalized);
    try {
      await Promise.all(normalized.map((item) => fetch(`/api/columns/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ position: item.position }),
      })));
    } catch {
      setColumns(previousColumns);
      setError("Не удалось переместить колонку");
    }
  }

  async function archiveColumnTasks(column: BoardColumn, onlyCompleted: boolean) {
    if (!window.confirm(onlyCompleted ? "Архивировать выполненные задачи в колонке?" : "Архивировать все задачи в колонке?")) return;
    try {
      const response = await fetch(`/api/columns/${column.id}/archive-tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ onlyCompleted }),
      });
      const data = await apiJson<{ taskIds: string[] }>(response, "Не удалось архивировать задачи");
      const now = new Date().toISOString();
      setTasks((current) => current.map((task) => data.taskIds.includes(task.id) ? { ...task, archived_at: now } : task));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось архивировать задачи");
    }
  }

  function upsertSticker(sticker: Sticker) {
    setStickers((current) => current.some((item) => item.id === sticker.id)
      ? current.map((item) => item.id === sticker.id ? sticker : item)
      : [...current, sticker]);
  }

  async function createSticker(state: { groupName: string; name: string; color: string; inheritIcon?: boolean }) {
    const response = await fetch(`/api/projects/${projectId}/stickers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state),
    });
    const { sticker } = await apiJson<{ sticker: Sticker }>(response, "Не удалось сохранить стикер");
    upsertSticker(sticker);
  }

  async function setStickerFilterVisibility(id: string, visible: boolean) {
    const response = await fetch(`/api/projects/${projectId}/sticker-filters`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filterKey: id, visible }),
    });
    await apiJson(response, "Не удалось сохранить настройки фильтра");
    setHiddenStickerFilters((current) => visible ? current.filter((key) => key !== id) : [...new Set([...current, id])]);
    if (!visible) {
      if (id === "deadline") setDeadlineRange(null);
      else setFilterSelection(id, []);
    }
  }

  async function saveStickerAutomation(rule: StickerAutomation | SystemStickerAutomation) {
    const response = await fetch(`/api/projects/${projectId}/sticker-automations`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rule),
    });
    const { automation } = await apiJson<{ automation: StickerAutomation | SystemStickerAutomation }>(response, "Не удалось сохранить автоматизацию");
    if ("group" in automation) {
      setSystemStickerAutomations((rules) => [
        ...rules.filter((item) => item.group !== automation.group),
        ...(automation.requireOnCreate || automation.defaultValue !== null ? [automation] : []),
      ]);
    } else {
      setStickerAutomations((rules) => [
        ...rules.filter((item) => item.groupName !== automation.groupName),
        ...(automation.requireOnCreate || automation.defaultStickerId ? [automation] : []),
      ]);
    }
  }

  function setFilterSelection(id: string, options: string[]) {
    const group = stickerFilters.find((filter) => filter.id === id);
    if (!group) return;
    const groupOptions = new Set(group.options.map((option) => option.id));
    setStickerSelection((current) => [...current.filter((option) => !groupOptions.has(option)), ...options]);
  }

  async function changeTaskSticker(taskId: string, sticker: Sticker, assigned: boolean) {
    const response = await fetch(`/api/tasks/${taskId}/stickers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stickerId: sticker.id, assigned }),
    });
    const { stickerIds } = await apiJson<{ stickerIds: string[] }>(response, "Не удалось обновить стикер");
    setTasks((current) => current.map((item) => item.id === taskId ? { ...item, sticker_ids: stickerIds } : item));
  }

  async function toggleSticker(task: Task, sticker: Sticker) {
    try {
      await changeTaskSticker(task.id, sticker, !task.sticker_ids?.includes(sticker.id));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось обновить стикер");
    }
  }

  async function restoreTask(taskId: string) {
    await updateTask(taskId, { archived: false });
  }

  function chooseCover(taskId: string) {
    coverTaskRef.current = taskId;
    coverInputRef.current?.click();
  }

  async function onCoverSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const taskId = coverTaskRef.current;
    event.target.value = "";
    if (!file || !taskId) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const image = new Image();
        const url = URL.createObjectURL(file);
        image.onload = () => {
          const scale = Math.min(1, 900 / image.width);
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(image.width * scale);
          canvas.height = Math.round(image.height * scale);
          canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(url);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        image.onerror = reject;
        image.src = url;
      });
      await updateTask(taskId, { coverUrl: dataUrl });
    } catch {
      setError("Не удалось загрузить обложку");
    }
  }

  async function deleteColumn(columnId: string) {
    const hiddenArchived = tasks.filter((task) => task.column_id === columnId && task.archived_at).length;
    const warning = hiddenArchived ? `Удалить колонку? Вместе с ней будут удалены все видимые задачи и ${hiddenArchived} скрытых архивных задач с комментариями.` : "Удалить колонку вместе со всеми задачами внутри?";
    if (!window.confirm(warning)) return;
    try {
      const response = await fetch(`/api/columns/${columnId}`, { method: "DELETE" });
      await apiJson(response, "Не удалось удалить колонку");
      setColumns((current) => current.filter((column) => column.id !== columnId));
      setTasks((current) => current.filter((task) => task.column_id !== columnId));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось удалить колонку");
    }
  }

  async function deleteTaskFromBoard(taskId: string) {
    if (!window.confirm("Удалить задачу вместе с комментариями?")) return;
    try {
      const response = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
      await apiJson(response, "Не удалось удалить задачу");
      setTasks((current) => current.filter((item) => item.id !== taskId));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось удалить задачу");
    }
  }

  async function createTask(columnId: string, title: string, values: TaskCreationValues) {
    const response = await fetch(`/api/projects/${projectId}/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, columnId, ...values }),
    });
    const { task } = await apiJson<{ task: Task }>(response, "Не удалось создать задачу");
    setTasks((current) => current.some((item) => item.id === task.id) ? current : [...current, task]);
  }

  async function executeTransfer(taskId: string, rule: TaskTransferRule) {
    try {
      const response = await fetch(`/api/transfer-rules/${rule.id}/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId }),
      });
      const data = await apiJson<{ task: Task }>(response, "Не удалось передать задачу");
      if (data.task.project_id === projectId) setTasks((current) => current.map((item) => item.id === taskId ? data.task : item));
      else setTasks((current) => current.filter((item) => item.id !== taskId));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось передать задачу");
    }
  }

  function showDropIndicator(next: { columnId: string; beforeTaskId: string | null }) {
    setDropIndicator((current) => current?.columnId === next.columnId && current.beforeTaskId === next.beforeTaskId ? current : next);
  }

  function taskDropPosition(event: DragEvent<HTMLDivElement>, columnTasks: Task[], taskIndex: number) {
    const rect = event.currentTarget.getBoundingClientRect();
    const after = event.clientY > rect.top + rect.height / 2;
    return after ? columnTasks[taskIndex + 1]?.id ?? null : columnTasks[taskIndex].id;
  }

  function onTaskDragStart(event: DragEvent<HTMLDivElement>, taskId: string) {
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  }

  async function onColumnDrop(event: DragEvent<HTMLElement>, targetColumn: BoardColumn) {
    event.preventDefault();
    setDropIndicator(null);
    const taskId = event.dataTransfer.getData("text/plain");
    const task = tasks.find((item) => item.id === taskId);
    if (!task) return;
    await reorderTask(taskId, targetColumn, null);
  }

  async function saveMember(memberId: string, patch: { role?: ProjectRole; department?: string; position?: string; hrRole?: string }) {
    const response = await fetch(`/api/projects/${projectId}/members`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: memberId, ...patch }),
    });
    const { member } = await apiJson<{ member: ProjectMember }>(response, "Не удалось сохранить участника");
    setMembers((current) => current.map((item) => item.user_id === memberId ? { ...item, ...member } : item));
  }

  useEffect(() => {
    if (!inviteOpen) return;
    setInviteProjectIds((cur) => cur.length ? cur : [projectId]);
    void fetch("/api/projects", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        const list = (data.projects ?? []) as { id: string; name: string; membership_role?: string }[];
        setInviteProjects(list.filter((pr) => pr.membership_role === "owner" || pr.membership_role === "manager"));
      })
      .catch(() => null);
    void fetch(`/api/projects/${projectId}/members`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        setPendingInvites((data.invitations ?? []) as { email: string; position: string; department: string; hrRole: string; extraProjectIds: string[] }[]);
      })
      .catch(() => null);
  }, [inviteOpen, projectId]);

  useEffect(() => {
    if (project?.name) setProjectNameDraft(project.name);
  }, [project?.name]);

  async function renameProject(name: string) {
    if (!project || !name.trim() || name.trim() === project.name) return;
    const response = await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    });
    if (response.ok) setProject((current) => current ? { ...current, name: name.trim() } : current);
  }

  async function changeProjectColor(color: string) {
    if (!project) return;
    setProject((current) => current ? { ...current, color } : current);
    await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ color }),
    });
  }

  async function inviteMember(event: FormEvent) {
    event.preventDefault();
    setInviteLoading(true);
    setNotice(null);
    setError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim().toLowerCase(),
          position: invitePosition.trim(),
          department: inviteDepartment.trim(),
          hrRole: inviteHrRole.trim(),
          projectIds: inviteProjectIds,
        }),
      });
      const data = await apiJson<{ invite_url: string }>(response, "Не удалось создать приглашение");
      setInviteUrl(data.invite_url);
      setNotice("Ссылка-приглашение создана. Отправьте её сотруднику лично.");

    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось создать приглашение");
    } finally {
      setInviteLoading(false);
    }
  }

  async function copyInviteLink() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setNotice("Ссылка скопирована. Отправьте её сотруднику лично.");
    } catch {
      setError("Не удалось скопировать ссылку автоматически. Выделите и скопируйте её вручную.");
    }
  }

  async function deleteProject() {
    if (!project || !window.confirm("Удалить проект вместе со всеми задачами? Действие необратимо.")) return;
    try {
      const response = await fetch(`/api/projects/${project.id}`, { method: "DELETE" });
      await apiJson(response, "Не удалось удалить проект");
      router.push("/dashboard");
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось удалить проект");
    }
  }

  if (loading) return <LoadingScreen label="Проверяем авторизацию..." />;

  const isOwner = project?.owner_id === user?.id;
  const canManageStickers = isOwner || members.some((member) => member.user_id === user?.id && member.role === "manager");

  const boardBackgroundStyle = project?.background_url ? {
    backgroundImage: `linear-gradient(rgba(245, 248, 250, 0.22), rgba(245, 248, 250, 0.22)), url(${JSON.stringify(project.background_url)})`,
    backgroundSize: "cover",
    backgroundPosition: "center",
  } : undefined;

  return (
    <AppShell user={user} activeProjectId={project?.id}>
    <div className="flex min-h-screen flex-col bg-[#f5f8fa]" style={boardBackgroundStyle}>
      <div className="border-b border-slate-200 bg-white/90 text-slate-900 backdrop-blur">
        <div className="flex flex-col gap-3 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button asChild variant="ghost" size="icon"><Link href="/dashboard"><ArrowLeft className="h-4 w-4" /></Link></Button>
            {canManageStickers ? (
              <Popover.Root>
                <Popover.Trigger asChild>
                  <button type="button" aria-label="Настройки проекта" title="Название и цвет проекта" className="h-10 w-2 cursor-pointer rounded-full transition hover:scale-110" style={{ backgroundColor: project?.color ?? "#cbd5e1" }} />
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Content align="start" sideOffset={8} className="z-50 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                    <p className="mb-2 text-[10px] font-semibold uppercase leading-3 text-slate-500">Название проекта</p>
                    <form className="mb-3 flex gap-1.5" onSubmit={(event) => { event.preventDefault(); void renameProject(projectNameDraft); }}>
                      <input value={projectNameDraft} onChange={(event) => setProjectNameDraft(event.target.value)} maxLength={120} className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 px-2 text-xs outline-none focus:border-blue-400" />
                      <Button type="submit" size="sm" className="h-8 px-2 text-xs">OK</Button>
                    </form>
                    <p className="mb-2 text-[10px] font-semibold uppercase leading-3 text-slate-500">Цвет проекта</p>
                    <div className="space-y-2">
                      {counterpartyColorRows.map((row, rowIdx) => (
                        <div key={rowIdx} className="flex items-center justify-between gap-1.5">
                          {row.map((color) => (
                            <Popover.Close asChild key={color}>
                              <button type="button" aria-label={`Цвет ${color}`} className="relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-full p-1" onClick={() => void changeProjectColor(color)}>
                                <span className="h-4 w-4 rounded-full" style={{ backgroundColor: color }} />
                                {project?.color?.toLowerCase() === color && <Check className="absolute h-2.5 w-2.5 text-white" strokeWidth={3} />}
                              </button>
                            </Popover.Close>
                          ))}
                        </div>
                      ))}
                    </div>
                  </Popover.Content>
                </Popover.Portal>
              </Popover.Root>
            ) : (
              <div className="h-10 w-2 rounded-full" style={{ backgroundColor: project?.color ?? "#cbd5e1" }} />
            )}
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold tracking-tight">{project?.name ?? "Проект"}</h1>
              <p className="truncate text-sm text-slate-500">{project?.description || "Kanban-доска проекта"}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-label="Участники проекта" title="Участники проекта" onClick={() => setMembersOpen(true)} className="mr-1 flex -space-x-2 rounded-full focus-visible:outline-2 focus-visible:outline-blue-300">
              {members.slice(0, 5).map((member) => {
                const profile = profilesById.get(member.user_id);
                const name = profile?.full_name || profile?.email || "Участник";
                return <span key={member.user_id} title={name} className={cn("inline-flex rounded-full", onlineUsers.has(member.user_id) && "ring-2 ring-emerald-500 ring-offset-1")}><Avatar className="border-2 border-white"><AvatarImage src={`/api/users/${member.user_id}/avatar`} alt="" /><AvatarFallback>{initials(name, profile?.email)}</AvatarFallback></Avatar></span>;
              })}
            </button>
            <Button variant="outline" size="sm" onClick={() => { setChatTarget(null); setChatListOpen(true); }}><MessageSquare className="h-4 w-4" /> Чаты</Button>
            <Button variant="outline" size="sm" onClick={() => setArchiveOpen(true)}><Archive className="h-4 w-4" /> Архив {archivedTasks.length ? `(${archivedTasks.length})` : ""}</Button>
            <Button variant="outline" size="sm" onClick={() => setInviteOpen(true)}><UserPlus className="h-4 w-4" /> Пригласить</Button>
            {isOwner && <Button variant="ghost" size="sm" onClick={deleteProject}><Trash2 className="h-4 w-4 text-red-600" /></Button>}
          </div>
        </div>
      </div>

      <main className="flex-1 overflow-x-auto px-1.5 py-2.5 md:px-3.5">
        {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {notice && <div className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">{notice}</div>}

        {project && <BoardStickerPanel
          key={project.id}
          boardName={project.name}
          filters={stickerFilters}
          hidden={hiddenStickerFilters}
          selection={stickerSelection}
          deadlineRange={deadlineRange}
          automations={automationsByGroup}
          systemAutomations={systemAutomationsByGroup}
          canManage={canManageStickers}
          onSelect={setFilterSelection}
          onClear={() => { setStickerSelection([]); setDeadlineRange(null); }}
          onCreate={createSticker}
          onEdit={(sticker) => setStickerEditor({ groupName: sticker?.group_name, sticker })}
          onManageMembers={() => setMembersOpen(true)}
          onVisibility={setStickerFilterVisibility}
          onDeadlineRange={setDeadlineRange}
          onAutomation={saveStickerAutomation}
          projectId={projectId}
          columns={columns}
          templates={templates}
          transferRules={transferRules}
          tasks={tasks}
          members={members}
          profiles={profiles}
          stickers={stickers}
          backgroundUrl={project.background_url ?? null}
          generalSettings={generalSettings}
          onGeneralSettings={saveGeneralSettings}
          onBackgroundSave={saveBoardBackground}
          onBackgroundSearch={searchBoardBackgrounds}
          onTemplateSaved={(template) => setTemplates((current) => [...current.filter((item) => item.id !== template.id), template].sort((a, b) => a.created_at.localeCompare(b.created_at)))}
          onTemplateDeleted={(templateId) => setTemplates((current) => current.filter((item) => item.id !== templateId))}
          onTransferRuleSaved={(rule) => setTransferRules((current) => [...current.filter((item) => item.id !== rule.id), rule].sort((a, b) => a.created_at.localeCompare(b.created_at)))}
          onTransferRuleDeleted={(ruleId) => setTransferRules((current) => current.filter((item) => item.id !== ruleId))}
          pinLabelOptions={project.pin_label_options ?? []}
          onPinLabelOptions={savePinLabelOptions}
          customLists={project.custom_lists ?? []}
          onCustomLists={saveCustomLists}
        />}

        {dataLoading ? (
          <div className="flex justify-center py-16 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Загружаем доску...</div>
        ) : (
          <div className="flex min-h-[calc(100vh-12rem)] items-start gap-[5px] pb-6">
            {columns.map((column) => {
              const columnTasks = visibleTasks.filter((task) => task.column_id === column.id && !task.archived_at).sort((a, b) => a.position - b.position);
              const columnArchived = visibleTasks.filter((task) => task.column_id === column.id && task.archived_at).sort((a, b) => new Date(b.archived_at!).getTime() - new Date(a.archived_at!).getTime());
              return (
                <section
                  key={column.id}
                  onDragOver={(event) => { event.preventDefault(); showDropIndicator({ columnId: column.id, beforeTaskId: null }); }}
                  onDrop={(event) => onColumnDrop(event, column)}
                  style={{ backgroundColor: softBackground(column.color), borderTopColor: column.color, borderTopWidth: 8 }}
                  className="relative flex max-h-[calc(100vh-8rem)] w-80 shrink-0 flex-col rounded-2xl border border-white/50 p-3 shadow-lg backdrop-blur-sm"
                >
                  <Popover.Root>
                    <Popover.Trigger asChild>
                      <button type="button" aria-label={`Цвет колонки ${column.title}`} title="Цвет колонки" className="absolute left-[-1px] right-[-1px] top-[-8px] z-20 h-2 cursor-pointer rounded-t-2xl" onClick={(event) => event.stopPropagation()} />
                    </Popover.Trigger>
                    <Popover.Portal>
                      <Popover.Content align="start" sideOffset={8} className="z-50 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-xl">
                        <p className="mb-2.5 text-[10px] uppercase leading-3 text-slate-500">Цвет колонки</p>
                        <div className="space-y-2.5">
                          {yougileColorRows.map((row) => (
                            <div key={row.join("-")} className="flex items-center justify-between gap-2.5">
                              {row.map((color) => (
                                <Popover.Close asChild key={color}>
                                  <button type="button" aria-label={`Цвет ${color}`} className="relative flex h-6 w-6 items-center justify-center rounded-full p-1" onClick={() => void updateColumn(column, { color })}>
                                    <span className="h-4 w-4 rounded-full" style={{ backgroundColor: color }} />
                                    {column.color.toLowerCase() === color && <Check className="absolute h-2.5 w-2.5 text-white" strokeWidth={3} />}
                                  </button>
                                </Popover.Close>
                              ))}
                            </div>
                          ))}
                        </div>
                      </Popover.Content>
                    </Popover.Portal>
                  </Popover.Root>
                  <div className="mb-3 flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">
                      {renamingColumnId === column.id ? (
                        <InlineRenameInput
                          label={`Название колонки ${column.title}`}
                          initialValue={column.title}
                          onSave={(title) => void updateColumn(column, { title })}
                          onClose={() => setRenamingColumnId(null)}
                          className="h-6 text-sm font-semibold"
                        />
                      ) : <h2 className="font-semibold">{column.title}</h2>}
                      {generalSettings.show_column_task_count && <span className="rounded-full bg-white px-2 py-0.5 text-xs text-slate-500">{columnTasks.length}</span>}
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Меню колонки ${column.title}`} className="h-7 w-7"><MoreVertical className="h-4 w-4 text-slate-500" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuItem onSelect={() => setRenamingColumnId(column.id)}><Pencil className="mr-2 h-4 w-4" /> Переименовать</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void archiveColumnTasks(column, false)}><Archive className="mr-2 h-4 w-4" /> Архивировать все задачи</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void archiveColumnTasks(column, true)}><Check className="mr-2 h-4 w-4" /> Архивировать выполненные</DropdownMenuItem>
                        <DropdownMenuItem disabled={columns.findIndex((item) => item.id === column.id) === 0} onSelect={() => void moveColumn(column, -1)}><ArrowLeft className="mr-2 h-4 w-4" /> Переместить влево</DropdownMenuItem>
                        <DropdownMenuItem disabled={columns.findIndex((item) => item.id === column.id) === columns.length - 1} onSelect={() => void moveColumn(column, 1)}><ArrowRight className="mr-2 h-4 w-4" /> Переместить вправо</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void duplicateColumn(column)}><Copy className="mr-2 h-4 w-4" /> Дублировать</DropdownMenuItem>
                        <DropdownMenuItem className="text-red-600 focus:text-red-700" onSelect={() => void deleteColumn(column.id)}><Trash2 className="mr-2 h-4 w-4" /> Удалить</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  <ColumnTaskForm requiredGroups={requiredStickerGroups} requiredSystems={requiredSystemGroups} stickerGroups={cardStickerGroups} templates={templates} onCreate={(title, values) => createTask(column.id, title, values)} />

                  <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
                    {columnTasks.map((task, taskIndex) => {
                      const availableTransferRules = transferRules.filter((rule) => rule.can_execute !== false && (rule.source_column_ids.length === 0 || rule.source_column_ids.includes(task.column_id)));
                      const isChatTaskOpen = chatTarget?.kind === "task" && chatTarget.taskId === task.id;
                      const assignedStickerIds = [
                        ...(task.sticker_ids ?? []),
                        ...taskAssigneeIds(task).map((userId) => `assignee:${userId}`),
                        ...(task.priority ? [`priority:${task.priority}`] : []),
                      ];
                      return (
                        <Fragment key={task.id}>
                        {dropIndicator?.columnId === column.id && dropIndicator.beforeTaskId === task.id && <div
                          onDragOver={(event) => { event.preventDefault(); event.stopPropagation(); showDropIndicator({ columnId: column.id, beforeTaskId: task.id }); }}
                          onDrop={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            setDropIndicator(null);
                            void reorderTask(event.dataTransfer.getData("text/plain"), column, task.id);
                          }}
                          className="-my-0.5 h-1 rounded-full bg-blue-500 shadow-[0_0_0_1px_rgb(255_255_255/0.7)]"
                        />}
                        <div
                          draggable
                          onDragStart={(event) => onTaskDragStart(event, task.id)}
                          onDragEnd={() => setDropIndicator(null)}
                          onDragOver={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            showDropIndicator({ columnId: column.id, beforeTaskId: taskDropPosition(event, columnTasks, taskIndex) });
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            const draggedTaskId = event.dataTransfer.getData("text/plain");
                            const beforeTaskId = taskDropPosition(event, columnTasks, taskIndex);
                            setDropIndicator(null);
                            if (draggedTaskId !== task.id) void reorderTask(draggedTaskId, column, beforeTaskId);
                          }}
                          onClick={() => { setChatTarget({ kind: "task", taskId: task.id }); setChatListOpen(false); }}
                          style={{ backgroundColor: task.color, ...(isChatTaskOpen ? { borderColor: alphaColor(readableForeground(task.color), 0.7), boxShadow: `0 0 0 3px ${alphaColor(readableForeground(task.color), 0.36)}, 0 0 24px 5px ${alphaColor(readableForeground(task.color), 0.46)}` } : {}) }}
                          className={`group/card cursor-pointer shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md [&_button]:cursor-pointer ${task.completed_at ? "opacity-60 saturate-75" : ""}`}
                        >
                          {task.cover_url && <div role="button" tabIndex={0} aria-label="Открыть обложку в полном размере" className="group/cover relative cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600" onClick={(event) => { event.stopPropagation(); setCoverPreview(task.cover_url ?? null); }} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); setCoverPreview(task.cover_url ?? null); } }}>
                            {/* eslint-disable-next-line @next/next/no-img-element -- user covers are already compressed data URLs */}
                            <img src={task.cover_url} alt="" draggable={false} className="h-28 w-full object-cover" />
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/0 opacity-0 transition group-hover/cover:bg-slate-950/25 group-hover/cover:opacity-100"><span className="rounded-full bg-white p-2 text-slate-800 shadow-lg"><ZoomIn aria-hidden className="size-5" /></span></span>
                          </div>}
                          <div className="p-3">
                            <div className="mb-2 flex items-start gap-2">
                              <span className="flex shrink-0 flex-col items-center">
                                <button
                                  type="button"
                                  aria-label={task.completed_at ? "Снять отметку выполнения" : "Отметить выполненной"}
                                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${task.completed_at ? "border-green-600 bg-green-500 text-white" : "border-slate-300 bg-white text-transparent hover:border-green-500"}`}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void updateTask(task.id, { completed: !task.completed_at });
                                  }}
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <TaskTimelineButton taskId={task.id} projectId={projectId} customLists={project?.custom_lists ?? []} />
                              </span>
                              {renamingTaskId === task.id ? (
                                <InlineRenameInput
                                  label={`Название задачи ${task.title}`}
                                  initialValue={task.title}
                                  onSave={(title) => void updateTask(task.id, { title })}
                                  onClose={() => setRenamingTaskId(null)}
                                  className="h-5 text-sm font-medium leading-5"
                                />
                              ) : <h3 className="min-w-0 flex-1 text-sm font-medium leading-5">{task.title}</h3>}
                              <div className="flex shrink-0 items-start gap-1" onClick={(event) => event.stopPropagation()}>
                                {availableTransferRules.length > 0 && <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon" aria-label="Передать задачу" title="Передать задачу" className="h-6 w-6 text-blue-700"><ArrowRight className="h-3.5 w-3.5" /></Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-64">
                                    {availableTransferRules.map((rule) => <DropdownMenuItem key={rule.id} onSelect={() => void executeTransfer(task.id, rule)}><ArrowRight className="mr-2 h-4 w-4" /> {rule.name}</DropdownMenuItem>)}
                                  </DropdownMenuContent>
                                </DropdownMenu>}
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon" aria-label="Меню задачи" className="h-6 w-6"><MoreVertical className="h-3.5 w-3.5" /></Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-64">
                                    <DropdownMenuItem onSelect={() => { setChatTarget({ kind: "task", taskId: task.id }); setChatListOpen(false); }}><MessageSquare className="mr-2 h-4 w-4" /> Открыть чат задачи</DropdownMenuItem>
                                    <DropdownMenuItem onSelect={() => setSelectedTask(task)}><Settings className="mr-2 h-4 w-4" /> Настройки задачи</DropdownMenuItem>
                                    <DropdownMenuItem onSelect={() => void updateTask(task.id, { completed: !task.completed_at })}>
                                      <Check className="mr-2 h-4 w-4" /> {task.completed_at ? "Снять отметку выполнения" : "Отметить выполненной"}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onSelect={() => setRenamingTaskId(task.id)}><Pencil className="mr-2 h-4 w-4" /> Переименовать</DropdownMenuItem>
                                    <DropdownMenuItem onSelect={() => void duplicateTask(task.id)}><Copy className="mr-2 h-4 w-4" /> Дублировать</DropdownMenuItem>
                                    <DropdownMenuItem onSelect={() => chooseCover(task.id)}><ImagePlus className="mr-2 h-4 w-4" /> Загрузить обложку…</DropdownMenuItem>
                                    <DropdownMenuItem onSelect={() => void copyTaskLink(task.id)}><Link2 className="mr-2 h-4 w-4" /> Копировать ссылку</DropdownMenuItem>
                                    <div className="px-2 py-1 text-xs font-medium text-slate-500">Переместить</div>
                                    {columns.filter((target) => target.id !== task.column_id).map((target) => (
                                      <DropdownMenuItem key={target.id} onSelect={() => void reorderTask(task.id, target)}>→ {target.title}</DropdownMenuItem>
                                    ))}
                                    <DropdownMenuItem onSelect={() => setMovingTask(task)}>В другой проект…</DropdownMenuItem>
                                    <div className="px-2 py-1 text-xs font-medium text-slate-500">Стикеры</div>
                                    {stickers.length === 0 ? <div className="px-2 py-1 text-xs text-slate-400">Сначала создайте стикер над доской</div> : stickers.map((sticker) => (
                                      <DropdownMenuItem key={sticker.id} onSelect={() => void toggleSticker(task, sticker)}>
                                        <span className="mr-2 flex h-4 w-4 items-center justify-center rounded-sm border border-slate-300" style={{ backgroundColor: sticker.color }}>{task.sticker_ids?.includes(sticker.id) ? "✓" : ""}</span>
                                        <StickerIcon name={sticker.icon} /> {sticker.name}
                                      </DropdownMenuItem>
                                    ))}
                                    <div className="px-2 py-2">
                                      <p className="mb-2 text-xs font-medium text-slate-500">Цвет задачи</p>
                                      <div className="grid grid-cols-8 gap-1.5">
                                        {["#ffffff", "#dbeafe", "#dcfce7", "#fef9c3", "#ffedd5", "#fee2e2", "#f3e8ff", "#e0f2fe"].map((color) => (
                                          <DropdownMenuItem asChild key={color}><button type="button" aria-label={`Цвет ${color}`} className="h-5 w-5 rounded-full border border-slate-300" style={{ backgroundColor: color }} onClick={() => void updateTask(task.id, { color })} /></DropdownMenuItem>
                                        ))}
                                      </div>
                                    </div>
                                    <DropdownMenuItem onSelect={() => void updateTask(task.id, { archived: true })}><Archive className="mr-2 h-4 w-4" /> Поместить в архив</DropdownMenuItem>
                                    <DropdownMenuItem className="text-red-600 focus:text-red-700" onSelect={() => void deleteTaskFromBoard(task.id)}>Удалить</DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                            </div>
                            {(generalSettings.show_task_id || generalSettings.show_comment_count) && (
                              <div className="mb-2 flex items-center gap-2 text-[11px] text-slate-400">
                                {generalSettings.show_task_id && <span>#{task.id.slice(0, 8)}</span>}
                                {generalSettings.show_comment_count && <span className="inline-flex items-center gap-1"><MessageSquare className="size-3" />{task.comments_count ?? 0}</span>}
                              </div>
                            )}
                            {task.description && <p className="mb-3 line-clamp-2 text-xs leading-5 text-slate-500">{task.description}</p>}
                            <div className="mb-2 flex flex-wrap items-center gap-1.5">
                              <TaskStickerControls
                                groups={cardStickerGroups}
                                hidden={hiddenStickerFilters}
                                deadline={taskDeadline(task)}
                                customsDeclarations={normalizeCustomsDeclarations(task.customs_declaration)}
                                completed={Boolean(task.completed_at)}
                                columnEnteredAt={task.column_entered_at}
                                archivedAt={task.archived_at}
                                columnTimeHidden={Boolean(task.column_time_hidden)}
                                onColumnTimeVisibility={(hidden) => patchTaskSticker(task.id, { columnTimeHidden: hidden })}
                                onDeadlineChange={(deadline) => patchTaskSticker(task.id, { deadline })}
                                onCustomsDeclarationChange={(values, base) => patchTaskSticker(task.id, { customsDeclarations: values, customsDeclarationsBase: base })}
                                customerName={task.customer_name ?? ""}
                                onCustomerChange={(name) => patchTaskSticker(task.id, { customerName: name })}
                                contractId={task.contract_id ?? null}
                                contractNumber={task.contract_number ?? ""}
                                contractDate={task.contract_date ?? null}
                                onContractChange={(id) => patchTaskSticker(task.id, { contractId: id })}
                                assignedIds={assignedStickerIds}
                                onChange={(group, sticker, assigned) => {
                                  if (group.id === "assignee") {
                                    const userId = sticker.id.slice("assignee:".length);
                                    const currentIds = taskAssigneeIds(task);
                                    return patchTaskSticker(task.id, { assigneeIds: assigned ? [...new Set([...currentIds, userId])] : currentIds.filter((id) => id !== userId) });
                                  }
                                  return group.id === "priority"
                                    ? patchTaskSticker(task.id, { priority: assigned ? sticker.id.slice("priority:".length) as Priority : null })
                                    : changeTaskSticker(task.id, sticker, assigned);
                                }}
                                onSettings={canManageStickers ? (settingsGroup, trigger) => setStickerEditor({ settingsGroup, trigger }) : undefined}
                                members={members}
                                profilesById={profilesById}
                                onManageMembers={() => setMembersOpen(true)}
                                assigneeRoles={(userId) => {
                                  const roles: string[] = [];
                                  if (taskAssigneeIds(task).includes(userId)) roles.push("Исполнитель");
                                  if (task.responsible_id === userId) roles.push("Ответственный");
                                  for (const item of task.role_assignments ?? []) if (item.userIds?.includes(userId)) roles.push(item.role);
                                  return roles;
                                }}
                              />
                            </div>
                          </div>
                        </div>
                        </Fragment>
                      );
                    })}
                    {dropIndicator?.columnId === column.id && dropIndicator.beforeTaskId === null && <div className="pointer-events-none -my-0.5 h-1 rounded-full bg-blue-500 shadow-[0_0_0_1px_rgb(255_255_255/0.7)]" />}
                    {columnArchived.length > 0 && (
                      <div className="mt-1 border-t border-slate-300/60 pt-1">
                        <button type="button" aria-expanded={openArchiveColumns.has(column.id)} onClick={() => toggleArchiveColumn(column.id)} className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700">
                          <ChevronDown className={`size-3.5 transition-transform ${openArchiveColumns.has(column.id) ? "" : "-rotate-90"}`} />
                          <Archive className="size-3.5" /> Архив ({columnArchived.length})
                        </button>
                        {openArchiveColumns.has(column.id) && columnArchived.map((task) => (
                          <div key={task.id} className="mb-1 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2 opacity-80">
                            <div className="min-w-0 flex-1">
                              <p className={`truncate text-xs font-medium text-slate-600 ${task.completed_at ? "line-through" : ""}`}>{task.title}</p>
                              <p className="text-[10px] text-slate-400">архивирована {new Date(task.archived_at!).toLocaleDateString("ru-RU")}</p>
                            </div>
                            <button type="button" title="Восстановить" aria-label={`Восстановить задачу «${task.title}»`} onClick={(event) => { event.stopPropagation(); void restoreTask(task.id); }} className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-slate-500 hover:bg-white hover:text-blue-700"><RotateCcw className="size-3.5" /></button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                </section>
              );
            })}

            <form onSubmit={addColumn} className="flex w-80 shrink-0 gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/70 p-3">
              <Input value={newColumnTitle} onChange={(event) => setNewColumnTitle(event.target.value)} placeholder="Название колонки" className="bg-white" />
              <Button variant="outline"><Plus className="h-4 w-4" /></Button>
            </form>
          </div>
        )}
      </main>

      <ImageLightbox src={coverPreview} alt="Обложка задачи" onClose={() => setCoverPreview(null)} />
      <input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => void onCoverSelected(event)} />

      <Dialog open={inviteOpen} onOpenChange={(open) => {
        setInviteOpen(open);
        if (!open) {
          setInviteEmail("");
          setInvitePosition("");
          setInviteDepartment("");
          setInviteHrRole("");
          setInviteUrl(null);
          setInviteProjectIds([]);
        }
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Пригласить участника</DialogTitle>
            <DialogDescription>Создайте одноразовую ссылку и отправьте её сотруднику лично. Ссылка действует 14 дней.</DialogDescription>
          </DialogHeader>
          <form onSubmit={inviteMember} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="invite-email">Email пользователя</Label>
              <Input id="invite-email" type="email" value={inviteEmail} onChange={(event) => {
                const nextEmail = event.target.value;
                setInviteEmail(nextEmail);
                setInviteUrl(null);
                const pending = pendingInvites.find((inv) => inv.email.toLowerCase() === nextEmail.trim().toLowerCase());
                if (pending) {
                  setInvitePosition(pending.position ?? "");
                  setInviteDepartment(pending.department ?? "");
                  setInviteHrRole(pending.hrRole ?? "");
                  const extras = Array.isArray(pending.extraProjectIds) ? pending.extraProjectIds : [];
                  setInviteProjectIds([...new Set([projectId, ...extras])]);
                }
              }} required placeholder="colleague@example.com" />
              {pendingInvites.some((inv) => inv.email.toLowerCase() === inviteEmail.trim().toLowerCase()) && (
                <p className="text-[11px] text-blue-600">Для этого email уже есть активное приглашение — данные подгружены, при создании ссылки оно обновится.</p>
              )}
            </div>
            {inviteProjects.length > 1 && (
              <div className="space-y-1.5">
                <Label className="text-xs">Доступ к проектам</Label>
                <div className="max-h-32 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2">
                  {inviteProjects.map((pr) => {
                    const checked = inviteProjectIds.includes(pr.id);
                    const isCurrent = pr.id === projectId;
                    return (
                      <label key={pr.id} className="flex cursor-pointer items-center gap-2 text-xs text-slate-700" title={isCurrent ? "Текущий проект — приглашение создаётся в нём" : undefined}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isCurrent}
                          onChange={(ev) => {
                            setInviteProjectIds((cur) => ev.target.checked ? [...new Set([...cur, pr.id])] : cur.filter((pid) => pid !== pr.id));
                            setInviteUrl(null);
                          }}
                          className="cursor-pointer"
                        />
                        <span className="truncate">{pr.name}{isCurrent ? " (текущий)" : ""}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label htmlFor="invite-position" className="text-xs">Должность</Label>
                <select id="invite-position" value={invitePosition} onChange={(event) => setInvitePosition(event.target.value)} className="h-8 w-full rounded-md border border-slate-200 bg-white px-1.5 text-xs">
                  <option value="">—</option>
                  {(project?.position_options ?? []).map((p) => <option key={p} value={p}>{p}</option>)}
                  {invitePosition && !(project?.position_options ?? []).includes(invitePosition) && <option value={invitePosition}>{invitePosition}</option>}
                </select>
                
              </div>
              <div className="space-y-1">
                <Label htmlFor="invite-department" className="text-xs">Отдел</Label>
                <select id="invite-department" value={inviteDepartment} onChange={(event) => setInviteDepartment(event.target.value)} className="h-8 w-full rounded-md border border-slate-200 bg-white px-1.5 text-xs">
                  <option value="">—</option>
                  {(project?.department_options ?? []).map((d) => <option key={d} value={d}>{d}</option>)}
                  {inviteDepartment && !(project?.department_options ?? []).includes(inviteDepartment) && <option value={inviteDepartment}>{inviteDepartment}</option>}
                </select>
                
              </div>
              <div className="space-y-1">
                <Label htmlFor="invite-hr-role" className="text-xs">Роль</Label>
                <select id="invite-hr-role" value={inviteHrRole} onChange={(event) => setInviteHrRole(event.target.value)} className="h-8 w-full rounded-md border border-slate-200 bg-white px-1.5 text-xs">
                  <option value="">—</option>
                  {(project?.role_options ?? ["Исполнитель", "Ответственный", "Контролёр"]).map((r) => <option key={r} value={r}>{r}</option>)}
                  {inviteHrRole && !(project?.role_options ?? ["Исполнитель", "Ответственный", "Контролёр"]).includes(inviteHrRole) && <option value={inviteHrRole}>{inviteHrRole}</option>}
                </select>
                
              </div>
            </div>
            <p className="text-[11px] leading-snug text-slate-400">Должность, отдел и роль будут присвоены сотруднику автоматически после входа по ссылке и попадут в раздел «Кадры».</p>
            {inviteUrl ? (
              <div className="space-y-2">
                <Label htmlFor="invite-url">Ссылка-приглашение</Label>
                <Input id="invite-url" value={inviteUrl} readOnly onFocus={(event) => event.target.select()} />
                <Button type="button" className="w-full" variant="outline" onClick={copyInviteLink}>Скопировать ссылку</Button>
              </div>
            ) : (
              <Button className="w-full" disabled={inviteLoading}>{inviteLoading && <Loader2 className="h-4 w-4 animate-spin" />} Создать ссылку</Button>
            )}
          </form>
        </DialogContent>
      </Dialog>

      <ProjectMembersDialog
        open={membersOpen}
        onOpenChange={setMembersOpen}
        members={members}
        profilesById={profilesById}
        canManage={canManageStickers}
        departmentOptions={project?.department_options ?? []}
        positionOptions={project?.position_options ?? []}
        roleOptions={project?.role_options ?? ["Исполнитель", "Ответственный", "Контролёр"]}
        onSave={saveMember}
        onInvite={() => {
          setMembersOpen(false);
          setInviteOpen(true);
        }}
      />

      <Dialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Архив задач</DialogTitle>
            <DialogDescription>Восстановите задачу на доску или оставьте её в архиве.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
            {archivedTasks.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">Архив пуст.</p> : archivedTasks.map((task) => {
              const column = columns.find((item) => item.id === task.column_id);
              return (
                <div key={task.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="min-w-0">
                    <p className={`truncate text-sm font-medium ${task.completed_at ? "text-slate-400 line-through" : ""}`}>{task.title}</p>
                    <p className="text-xs text-slate-500">{column?.title ?? "Колонка удалена"} · архивирована {new Date(task.archived_at!).toLocaleDateString("ru-RU")}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => void restoreTask(task.id)}><RotateCcw className="h-4 w-4" /> Восстановить</Button>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {stickerEditor && (
        <StickerEditorDialog
          editor={stickerEditor}
          groups={stickerGroups}
          onClose={() => setStickerEditor(null)}
          onSaved={upsertSticker}
          onDeleted={(stickerId) => {
            setStickers((current) => current.filter((item) => item.id !== stickerId));
            setStickerSelection((current) => current.filter((id) => id !== stickerId));
            setTasks((current) => current.map((task) => ({ ...task, sticker_ids: (task.sticker_ids ?? []).filter((id) => id !== stickerId) })));
          }}
        />
      )}


      <button
        type="button"
        aria-label={chatTarget || chatListOpen ? "Скрыть панель чата" : "Открыть панель чата"}
        title={chatTarget || chatListOpen ? "Скрыть чат" : "Открыть чат"}
        onClick={() => {
          if (chatTarget || chatListOpen) {
            setChatTarget(null);
            setChatListOpen(false);
          } else setChatListOpen(true);
        }}
        style={{ right: chatTarget || chatListOpen ? "min(28rem, 100vw)" : 0 }}
        className="fixed top-1/2 z-30 flex h-20 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-l-xl border border-r-0 border-slate-200 bg-white text-slate-500 shadow-lg transition-[right] duration-200 hover:text-blue-700"
      >
        {chatTarget || chatListOpen ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
      </button>

      {renderedChatTarget ? (() => {
        const targetProjectId = renderedChatTarget.kind === "project" ? renderedChatTarget.projectId : renderedChatTarget.kind === "task" ? renderedChatTarget.projectId ?? projectId : projectId;
        const targetProject = (targetProjectId === projectId ? project : null) ?? chatProjects.find((item) => item.id === targetProjectId);
        return <ChatPanel
          key={renderedChatTarget.kind === "task" ? `task-${renderedChatTarget.taskId}` : renderedChatTarget.kind === "project" ? `project-${renderedChatTarget.projectId}` : renderedChatTarget.kind}
          open={Boolean(chatTarget)}
          endpoint={renderedChatTarget.kind === "task" ? `/api/tasks/${renderedChatTarget.taskId}/comments` : renderedChatTarget.kind === "project" ? `/api/projects/${renderedChatTarget.projectId}/chat` : renderedChatTarget.kind === "company" ? "/api/company/chat" : "/api/chats/notes"}
          title={renderedChatTarget.kind === "task" ? chatTask?.title ?? "Чат задачи" : renderedChatTarget.kind === "project" ? `Чат ${targetProject?.name ?? "проекта"}` : renderedChatTarget.kind === "company" ? "Общий чат компании" : "Заметки"}
          subtitle={renderedChatTarget.kind === "task" ? "Чат задачи" : renderedChatTarget.kind === "project" ? "Чат проекта" : renderedChatTarget.kind === "company" ? "Чат компании" : "Личные заметки для себя"}
          emptyText={renderedChatTarget.kind === "personal" ? "Здесь пока пусто. Напишите заметку для себя" : "Здесь пока пусто. Напишите сообщение в чат"}
          profilesById={profilesById}
          currentUserId={user?.id}
          realtimeTick={realtimeTick}
          localProjectId={projectId}
          target={renderedChatTarget}
          jumpMessageId={chatTarget ? chatJumpMessageId : null}
          onJumpHandled={() => setChatJumpMessageId(null)}
          defaultTaskColumnId={columns[0]?.id}
          localProjectName={project?.name}
          requiredStickerGroups={requiredStickerGroups}
          requiredSystemGroups={requiredSystemGroups}
          cardStickerGroups={cardStickerGroups}
          pinLabelOptions={targetProject?.pin_label_options ?? []}
          customLists={targetProject?.custom_lists ?? []}
          accentColor={renderedChatTarget.kind === "task" ? chatTask?.color : undefined}
          forwardTargets={[
            { key: "company", label: "Общий чат компании", endpoint: "/api/company/chat" },
            { key: "notes", label: "Заметки", endpoint: "/api/chats/notes" },
            ...(chatProjects.length ? chatProjects : project ? [project] : []).map((item) => ({ key: `project-${item.id}`, label: `Чат проекта: ${item.name}`, endpoint: `/api/projects/${item.id}/chat` })),
            ...tasks.map((task) => ({ key: `task-${task.id}`, label: `Задача: ${task.title}`, endpoint: `/api/tasks/${task.id}/comments` })),
          ]}
          onBack={() => { setChatTarget(null); setChatListOpen(true); }}
          onClose={() => { setChatTarget(null); setChatListOpen(false); }}
        />;
      })() : null}
      <ChatListPanel
        open={chatListOpen}
        projects={chatProjects.length ? chatProjects : project ? [project] : []}
        activeProjectId={projectId}
        tasks={tasks}
        activeKey={chatTarget ? chatKeyFor(chatTarget) : null}
        onSelect={(target, jumpMessageId) => { setChatTarget(target); setChatJumpMessageId(jumpMessageId ?? null); setChatListOpen(false); }}
        onClose={() => setChatListOpen(false)}
      />

      <MoveTaskDialog
        task={movingTask}
        open={Boolean(movingTask)}
        currentProjectId={projectId}
        onOpenChange={(open) => !open && setMovingTask(null)}
        onMoved={(task) => {
          if (task.project_id === projectId) {
            setTasks((current) => current.map((item) => item.id === task.id ? task : item));
          } else {
            setTasks((current) => current.filter((item) => item.id !== task.id));
          }
          setMovingTask(null);
        }}
      />

      <TaskDialog
        key={selectedTask?.id ?? "empty"}
        task={selectedTask}
        open={Boolean(selectedTask)}
        onOpenChange={(open) => !open && setSelectedTask(null)}
        columns={columns}
        members={members}
        profilesById={profilesById}
        realtimeTick={realtimeTick}
        onSaved={(task) => {
          setTasks((current) => current.map((item) => item.id === task.id ? task : item));
          setSelectedTask(task);
        }}
        onDeleted={(taskId) => {
          setTasks((current) => current.filter((item) => item.id !== taskId));
          setSelectedTask(null);
        }}
      />
    </div>
    </AppShell>
  );
}

function ProjectMembersDialog({ open, onOpenChange, members, profilesById, canManage, departmentOptions, positionOptions, roleOptions, onSave, onInvite }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  members: ProjectMember[];
  profilesById: Map<string, Profile>;
  canManage: boolean;
  departmentOptions: string[];
  positionOptions: string[];
  roleOptions: string[];
  onSave: (memberId: string, patch: { role?: ProjectRole; department?: string; position?: string; hrRole?: string }) => Promise<void>;
  onInvite: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Участники проекта</DialogTitle>
          <DialogDescription>Управляющий может назначать роли и отделы участникам.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] overflow-y-auto rounded-lg border border-slate-200">
          <div className="grid grid-cols-[minmax(0,1fr)_110px_110px_110px_110px_86px] items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500 max-md:grid-cols-[minmax(0,1fr)_110px]">
            <span>Имя</span><span className="max-md:hidden">Отдел</span><span className="max-md:hidden">Должность</span><span className="max-md:hidden">Роль</span><span className="max-md:hidden">Доступ</span><span className="max-md:hidden" />
          </div>
          {members.map((member) => <ProjectMemberRow key={`${member.user_id}:${member.role}:${member.department}:${member.position}:${member.hr_role}`} member={member} profile={profilesById.get(member.user_id)} canManage={canManage} departmentOptions={departmentOptions} positionOptions={positionOptions} roleOptions={roleOptions} onSave={onSave} />)}
        </div>
        {canManage && <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={onInvite}><UserPlus className="h-4 w-4" /> Добавить сотрудников в проект</Button>
        </div>}
      </DialogContent>
    </Dialog>
  );
}

function ProjectMemberRow({ member, profile, canManage, departmentOptions, positionOptions, roleOptions, onSave }: {
  member: ProjectMember;
  profile?: Profile;
  canManage: boolean;
  departmentOptions: string[];
  positionOptions: string[];
  roleOptions: string[];
  onSave: (memberId: string, patch: { role?: ProjectRole; department?: string; position?: string; hrRole?: string }) => Promise<void>;
}) {
  const [department, setDepartment] = useState(member.department);
  const [position, setPosition] = useState(member.position ?? "");
  const [hrRole, setHrRole] = useState(member.hr_role ?? "");
  const [role, setRole] = useState<ProjectRole>(member.role);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const owner = member.role === "owner";
  const changed = department.trim() !== member.department || position !== (member.position ?? "") || hrRole !== (member.hr_role ?? "") || role !== member.role;

  async function save() {
    if (!changed || pending || !department.trim()) return;
    setPending(true);
    setError("");
    try {
      await onSave(member.user_id, {
        ...(role !== member.role ? { role } : {}),
        ...(department.trim() !== member.department ? { department: department.trim() } : {}),
        ...(position !== (member.position ?? "") ? { position: position.trim() } : {}),
        ...(hrRole !== (member.hr_role ?? "") ? { hrRole: hrRole.trim() } : {}),
      });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить участника");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_110px_110px_110px_110px_86px] items-center gap-2 border-b border-slate-100 px-3 py-2 last:border-b-0 max-md:grid-cols-[minmax(0,1fr)_110px]">
      <div className="flex min-w-0 items-center gap-2">
        <AssigneeAvatar userId={member.user_id} profile={profile} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{profile?.full_name || profile?.email || "Участник"}</p>
          {profile?.full_name && <p className="truncate text-xs text-slate-500">{profile.email}</p>}
        </div>
      </div>
      <><Input list={`departments-${member.user_id}`} aria-label={`Отдел участника ${profile?.full_name || profile?.email || "Участник"}`} value={department} disabled={!canManage || owner || pending} onChange={(event) => setDepartment(event.target.value)} className="h-8 max-md:col-start-1" /><datalist id={`departments-${member.user_id}`}>{departmentOptions.map((item) => <option key={item} value={item} />)}</datalist></>
      <><Input list={`positions-${member.user_id}`} placeholder="Должность" aria-label={`Должность участника ${profile?.full_name || profile?.email || "Участник"}`} value={position} disabled={!canManage || owner || pending} onChange={(event) => setPosition(event.target.value)} className="h-8 max-md:col-start-1" /><datalist id={`positions-${member.user_id}`}>{positionOptions.map((item) => <option key={item} value={item} />)}</datalist></>
      <><Input list={`hrroles-${member.user_id}`} placeholder="Роль" aria-label={`Роль участника ${profile?.full_name || profile?.email || "Участник"}`} value={hrRole} disabled={!canManage || owner || pending} onChange={(event) => setHrRole(event.target.value)} className="h-8 max-md:col-start-1" /><datalist id={`hrroles-${member.user_id}`}>{roleOptions.map((item) => <option key={item} value={item} />)}</datalist></>
      <Select value={role} disabled={!canManage || owner || pending} onValueChange={(value) => setRole(value as ProjectRole)}>
        <SelectTrigger aria-label={`Роль участника ${profile?.full_name || profile?.email || "Участник"}`} className="h-8"><SelectValue /></SelectTrigger>
        <SelectContent>
          {owner ? <SelectItem value="owner">Владелец</SelectItem> : <><SelectItem value="manager">Управляющий</SelectItem><SelectItem value="member">Участник</SelectItem></>}
        </SelectContent>
      </Select>
      <Button type="button" size="sm" variant="outline" disabled={!canManage || owner || pending || !changed || !department.trim()} onClick={() => void save()}>Сохранить</Button>
      {error && <p role="alert" className="col-span-full text-xs text-red-700">{error}</p>}
    </div>
  );
}

function ColumnTaskForm({ requiredGroups, requiredSystems, stickerGroups, templates, onCreate }: {
  requiredGroups: [string, Sticker[]][];
  requiredSystems: SystemStickerGroup[];
  stickerGroups: CardStickerGroup[];
  templates: TaskTemplate[];
  onCreate: (title: string, values: TaskCreationValues) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [selection, setSelection] = useState(() => new Map<string, string>());
  const [templateId, setTemplateId] = useState("");
  const [systemSelection, setSystemSelection] = useState<Partial<Record<SystemStickerGroup, string>>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const pickedIds = requiredGroups.flatMap(([group, options]) => options.find((option) => option.id === selection.get(group))?.id ?? []);
  const hasAllChoices = pickedIds.length === requiredGroups.length && requiredSystems.every((group) => group === "deadline"
    ? /^\d{4}-\d{2}-\d{2}$/.test(systemSelection[group] ?? "")
    : stickerGroups.find((item) => item.id === group)?.options.some((option) => option.id === systemSelection[group]));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || pending || !hasAllChoices) return;
    setPending(true);
    setError("");
    try {
      const values: TaskCreationValues = { stickerIds: pickedIds, ...(templateId ? { templateId } : {}) };
      if (requiredSystems.includes("assignee")) values.assigneeId = systemSelection.assignee?.slice("assignee:".length);
      if (requiredSystems.includes("priority")) values.priority = systemSelection.priority?.slice("priority:".length) as Priority;
      if (requiredSystems.includes("deadline")) values.deadline = { start: null, end: systemSelection.deadline ?? null };
      await onCreate(title.trim(), values);
      setTitle("");
      setTemplateId("");
      setSelection(new Map());
      setSystemSelection({});
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось создать задачу");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="mb-3 space-y-2">
      <div className="flex gap-2">
        <textarea
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            event.target.style.height = "auto";
            event.target.style.height = `${event.target.scrollHeight}px`;
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              if (!pending && title.trim() && hasAllChoices) event.currentTarget.form?.requestSubmit();
            }
          }}
          ref={(el) => {
            if (el) {
              el.style.height = "auto";
              el.style.height = `${el.scrollHeight}px`;
            }
          }}
          placeholder="+ Добавить задачу"
          maxLength={300}
          rows={1}
          disabled={pending}
          className="min-h-9 w-full resize-none overflow-hidden rounded-md border-0 bg-white/85 px-3 py-2 text-sm shadow-sm outline-none focus:ring-2 focus:ring-blue-300"
        />
        <Button size="icon" aria-label="Добавить задачу" className="h-9 w-9 shrink-0" variant="secondary" disabled={pending || !title.trim() || !hasAllChoices}><Plus aria-hidden className="h-4 w-4" /></Button>
      </div>
      {title.trim() && templates.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-700">Шаблон задачи</p>
          <Select value={templateId || "none"} disabled={pending} onValueChange={(value) => {
            const id = value === "none" ? "" : value;
            setTemplateId(id);
            const template = templates.find((item) => item.id === id);
            if (!template) return;
            setSelection((current) => {
              const next = new Map(current);
              for (const [group, options] of requiredGroups) {
                const option = options.find((item) => template.sticker_ids.includes(item.id));
                if (option) next.set(group, option.id);
              }
              return next;
            });
            setSystemSelection((current) => ({
              ...current,
              ...(requiredSystems.includes("assignee") && template.assignee_ids[0] ? { assignee: `assignee:${template.assignee_ids[0]}` } : {}),
              ...(requiredSystems.includes("priority") && template.priority ? { priority: `priority:${template.priority}` } : {}),
            }));
          }}>
            <SelectTrigger aria-label="Шаблон задачи" className="h-8"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="none">Без шаблона</SelectItem>{templates.map((template) => <SelectItem key={template.id} value={template.id}>{template.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}
      {title.trim() && requiredGroups.map(([group, options]) => (
        <div key={group} className="space-y-1">
          <p className="text-xs font-medium text-slate-700">{group} <span className="text-red-700">*</span></p>
          <Select value={options.some((option) => option.id === selection.get(group)) ? selection.get(group) : ""} disabled={pending} onValueChange={(id) => setSelection((current) => new Map(current).set(group, id))}>
            <SelectTrigger aria-label={`Обязательный стикер «${group}»`} className="h-8"><SelectValue placeholder="Выберите состояние" /></SelectTrigger>
            <SelectContent>{options.map((option) => <SelectItem key={option.id} value={option.id}><StickerChip sticker={option} /></SelectItem>)}</SelectContent>
          </Select>
        </div>
      ))}
      {title.trim() && requiredSystems.map((group) => (
        <div key={group} className="space-y-1">
          <p className="text-xs font-medium text-slate-700">{systemFilterNames[group]} <span className="text-red-700">*</span></p>
          {group === "deadline" ? (
            <Input type="date" max="9999-12-31" aria-label="Обязательный стикер «Дедлайн»" value={systemSelection.deadline ?? ""} disabled={pending} onChange={(event) => setSystemSelection((current) => ({ ...current, deadline: event.target.value }))} className="h-8" />
          ) : (
            <Select value={systemSelection[group] ?? ""} disabled={pending} onValueChange={(value) => setSystemSelection((current) => ({ ...current, [group]: value }))}>
              <SelectTrigger aria-label={`Обязательный стикер «${systemFilterNames[group]}»`} className="h-8"><SelectValue placeholder="Выберите состояние" /></SelectTrigger>
              <SelectContent>{stickerGroups.find((item) => item.id === group)?.options.map((option) => <SelectItem key={option.id} value={option.id}><StickerChip sticker={option} /></SelectItem>)}</SelectContent>
            </Select>
          )}
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}

function StickerEditorDialog({
  editor,
  groups,
  onClose,
  onSaved,
  onDeleted,
}: {
  editor: StickerEditor;
  groups: Map<string, Sticker[]>;
  onClose: () => void;
  onSaved: (sticker: Sticker) => void;
  onDeleted: (stickerId: string) => void;
}) {
  const settings = "settingsGroup" in editor ? editor : null;
  const [stateEdit, setStateEdit] = useState<StickerEdit | null>(null);
  const edit = "settingsGroup" in editor ? stateEdit : editor;
  const title = edit ? edit.sticker ? "Изменить состояние стикера" : edit.groupName ? "Добавить состояние" : "Создать группу стикеров" : `Настройки стикера «${settings?.settingsGroup}»`;
  const description = edit
    ? edit.sticker ? "Измените название, цвет, иконку или группу этого состояния." : "Назовите состояние, которое можно назначать задачам."
    : "Изменения применятся ко всем задачам этой доски с этим стикером.";

  function finishEdit() {
    if (settings) setStateEdit(null);
    else onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={`flex max-h-[calc(100dvh-48px)] flex-col gap-0 overflow-hidden rounded-lg p-0 shadow-xl ${settings ? "max-w-[732px]" : "max-w-md"}`}
        onCloseAutoFocus={settings?.trigger ? (event) => {
          if (!settings.trigger?.isConnected) return;
          event.preventDefault();
          settings.trigger.focus();
        } : undefined}
      >
        <DialogHeader className="shrink-0 border-b border-slate-200 px-5 py-4 pr-12">
          {settings && edit && <button type="button" className="mb-2 flex w-fit items-center gap-1 text-sm text-blue-700 hover:underline" onClick={() => setStateEdit(null)}><ArrowLeft className="size-4" /> К состояниям</button>}
          <DialogTitle className="wrap-break-word">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {edit ? (
          <StickerEditorForm
            key={edit.sticker?.id ?? "new"}
            editor={edit}
            focusName={Boolean(settings)}
            onSaved={(sticker) => { onSaved(sticker); finishEdit(); }}
            onDeleted={(id) => { onDeleted(id); finishEdit(); }}
          />
        ) : settings && (
          <div className="min-h-0 space-y-2 overflow-y-auto p-5">
            <h3 className="text-sm font-semibold">Состояния</h3>
            <div className="divide-y divide-slate-100">
              {groups.get(settings.settingsGroup)?.map((sticker) => (
                <button key={sticker.id} type="button" aria-label={`Изменить «${sticker.name}»`} className="flex min-h-9 w-full items-center justify-between gap-2 rounded-md px-2 text-left hover:bg-slate-50" onClick={() => setStateEdit({ sticker })}>
                  <StickerChip sticker={sticker} />
                  <Pencil aria-hidden className="size-4 shrink-0 text-slate-500" />
                </button>
              ))}
            </div>
            <button type="button" className="flex items-center gap-1 text-sm text-blue-700 hover:underline" onClick={() => setStateEdit({ groupName: settings.settingsGroup })}><Plus className="size-4" /> Добавить состояние</button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function StickerEditorForm({
  editor,
  focusName,
  onSaved,
  onDeleted,
}: {
  editor: StickerEdit;
  focusName: boolean;
  onSaved: (sticker: Sticker) => void;
  onDeleted: (stickerId: string) => void;
}) {
  const existing = editor.sticker;
  const [groupName, setGroupName] = useState(existing?.group_name || editor.groupName || "");
  const [name, setName] = useState(existing?.name ?? "");
  const [color, setColor] = useState<string>(existing?.color ?? stickerColors[0][0]);
  const [icon, setIcon] = useState<string | null>(existing?.icon ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const params = useParams<{ id: string }>();

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || !groupName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(existing ? `/api/stickers/${existing.id}` : `/api/projects/${params.id}/stickers`, {
        method: existing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), color, icon, groupName: groupName.trim() }),
      });
      const data = await apiJson<{ sticker: Sticker }>(response, "Не удалось сохранить стикер");
      onSaved(data.sticker);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось сохранить стикер");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!existing || !window.confirm("Удалить стикер со всех задач?")) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/stickers/${existing.id}`, { method: "DELETE" });
      await apiJson(response, "Не удалось удалить стикер");
      onDeleted(existing.id);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось удалить стикер");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="min-h-0 space-y-4 overflow-y-auto p-5">
      <div className="space-y-2">
        <Label htmlFor="sticker-group-name">Группа</Label>
        <Input id="sticker-group-name" value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="Например: Тип задачи" maxLength={80} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="sticker-state-name">Название состояния</Label>
        <Input id="sticker-state-name" autoFocus={focusName} value={name} onChange={(event) => setName(event.target.value)} placeholder="Например: Mobile & Web" maxLength={80} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="sticker-icon">Иконка</Label>
        <StickerIconPicker icon={icon} onChange={setIcon} />
      </div>
      <div className="space-y-2">
        <Label>Цвет</Label>
        <div className="flex flex-wrap gap-2">
          {stickerColors.map(([hex, label]) => <button key={hex} type="button" aria-label={label} aria-pressed={color === hex} className={`h-7 w-7 rounded-full border-2 ${color === hex ? "border-blue-600" : "border-white"}`} style={{ backgroundColor: hex }} onClick={() => setColor(hex)} />)}
        </div>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex items-center justify-between gap-2">
        {existing ? <Button type="button" variant="destructive" disabled={saving} onClick={() => void remove()}><Trash2 className="h-4 w-4" /> Удалить</Button> : <span />}
        <Button disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} Сохранить</Button>
      </div>
    </form>
  );
}

function MoveTaskDialog({
  task,
  open,
  currentProjectId,
  onOpenChange,
  onMoved,
}: {
  task: Task | null;
  open: boolean;
  currentProjectId: string;
  onOpenChange: (open: boolean) => void;
  onMoved: (task: Task) => void;
}) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [targetProjectId, setTargetProjectId] = useState("");
  const [targetColumns, setTargetColumns] = useState<BoardColumn[]>([]);
  const [targetColumnId, setTargetColumnId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/projects", { cache: "no-store" })
      .then(async (response) => {
        const data = await apiJson<{ projects: Project[] }>(response, "Не удалось загрузить проекты");
        if (!active) return;
        const available = data.projects.filter((project) => project.id !== currentProjectId);
        setProjects(available);
        setTargetProjectId((current) => current || available[0]?.id || "");
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Не удалось загрузить проекты");
      });
    return () => { active = false; };
  }, [open, currentProjectId]);

  useEffect(() => {
    if (!open || !targetProjectId) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        setTargetColumns([]);
        setTargetColumnId("");
      }
    });
    fetch(`/api/projects/${targetProjectId}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await apiJson<{ columns: BoardColumn[] }>(response, "Не удалось загрузить колонки проекта");
        if (!active) return;
        const ordered = (data.columns ?? []).sort((a, b) => a.position - b.position);
        setTargetColumns(ordered);
        setTargetColumnId(ordered[0]?.id ?? "");
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Не удалось загрузить колонки проекта");
      });
    return () => { active = false; };
  }, [open, targetProjectId]);

  async function move() {
    if (!task || !targetProjectId || !targetColumnId) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: targetProjectId, columnId: targetColumnId }),
      });
      const data = await apiJson<{ task: Task }>(response, "Не удалось переместить задачу");
      onMoved(data.task);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось переместить задачу");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Переместить задачу в другой проект</DialogTitle>
          <DialogDescription>Стикеры текущего проекта будут сняты. Исполнитель и ответственный сохранятся, если они участвуют в целевом проекте.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Проект</Label>
            <Select value={targetProjectId} onValueChange={setTargetProjectId}>
              <SelectTrigger><SelectValue placeholder="Выберите проект" /></SelectTrigger>
              <SelectContent>
                {projects.map((project) => <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Колонка</Label>
            <Select value={targetColumnId} onValueChange={setTargetColumnId}>
              <SelectTrigger><SelectValue placeholder="Выберите колонку" /></SelectTrigger>
              <SelectContent>
                {targetColumns.map((column) => <SelectItem key={column.id} value={column.id}>{column.title}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {projects.length === 0 && <p className="text-sm text-slate-500">Нет других доступных проектов.</p>}
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button className="w-full" disabled={loading || !targetProjectId || !targetColumnId} onClick={() => void move()}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />} Переместить
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TaskDialog({
  task,
  open,
  onOpenChange,
  columns,
  members,
  profilesById,
  realtimeTick,
  onSaved,
  onDeleted,
}: {
  task: Task | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  columns: BoardColumn[];
  members: ProjectMember[];
  profilesById: Map<string, Profile>;
  realtimeTick: number;
  onSaved: (task: Task) => void;
  onDeleted: (taskId: string) => void;
}) {
  const [draft, setDraft] = useState<Task | null>(task);
  const [deadlineDraft, setDeadlineDraft] = useState<DeadlineValue | null>(null);
  const [deadlineOpen, setDeadlineOpen] = useState(false);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [commentText, setCommentText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!task) return;
    let active = true;
    fetch(`/api/tasks/${task.id}/comments`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить комментарии");
        if (active) setComments(data.comments ?? []);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Не удалось загрузить комментарии");
      });
    return () => {
      active = false;
    };
  }, [task, realtimeTick]);

  if (!task || !draft) return null;
  const taskId = task.id;
  const initialTask = task;
  const deadline = deadlineDraft ?? taskDeadline(initialTask);

  async function saveTask(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError(null);
    const payload: Record<string, unknown> = {};
    if (draft.title !== initialTask.title) payload.title = draft.title;
    if ((draft.description || null) !== initialTask.description) payload.description = draft.description || null;
    if (draft.priority !== initialTask.priority) payload.priority = draft.priority;
    if (deadlineDraft) payload.deadline = deadlineDraft;
    if (!sameIds(taskAssigneeIds(draft), taskAssigneeIds(initialTask))) payload.assigneeIds = taskAssigneeIds(draft);
    if ((draft.responsible_id || null) !== initialTask.responsible_id) payload.responsibleId = draft.responsible_id || null;
    if (draft.column_id !== initialTask.column_id) payload.columnId = draft.column_id;
    try {
      const response = await fetch(`/api/tasks/${draft.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await apiJson<{ task: Task }>(response, "Не удалось сохранить задачу");
      setDeadlineDraft(null);
      setDraft(data.task);
      onSaved(data.task);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось сохранить задачу");
    } finally {
      setSaving(false);
    }
  }

  async function removeTask() {
    if (!window.confirm("Удалить задачу вместе с комментариями?")) return;
    try {
      const response = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
      await apiJson(response, "Не удалось удалить задачу");
      onDeleted(taskId);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось удалить задачу");
    }
  }

  async function addComment(event: FormEvent) {
    event.preventDefault();
    if (!commentText.trim()) return;
    const content = commentText.trim();
    setCommentText("");
    try {
      const response = await fetch(`/api/tasks/${taskId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = await apiJson<{ comment: TaskComment }>(response, "Не удалось добавить комментарий");
      setComments((current) => [...current, data.comment]);
    } catch (actionError) {
      setCommentText(content);
      setError(actionError instanceof Error ? actionError.message : "Не удалось добавить комментарий");
    }
  }

  function toggleAssignee(userId: string, checked: boolean) {
    if (!draft) return;
    const currentIds = taskAssigneeIds(draft);
    const nextIds = checked ? [...new Set([...currentIds, userId])] : currentIds.filter((id) => id !== userId);
    setDraft({ ...draft, assignee_ids: nextIds, assignee_id: nextIds[0] ?? null });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Задача</DialogTitle>
          <DialogDescription>Редактируйте параметры и обсуждайте задачу с командой.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <form onSubmit={saveTask} className="space-y-4">
            <div className="space-y-2">
              <Label>Название</Label>
              <Input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} required />
            </div>
            <div className="space-y-2">
              <Label>Описание</Label>
              <Textarea value={draft.description ?? ""} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Что нужно сделать, критерии готовности, ссылки" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Колонка</Label>
                <Select value={draft.column_id} onValueChange={(value) => setDraft({ ...draft, column_id: value })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{columns.map((column) => <SelectItem key={column.id} value={column.id}>{column.title}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Приоритет</Label>
                <Select value={draft.priority ?? "none"} onValueChange={(value) => setDraft({ ...draft, priority: value === "none" ? null : value as Priority })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Без приоритета</SelectItem>
                    {Object.entries(priorityLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="task-deadline">Дедлайн</Label>
                <Popover.Root open={deadlineOpen} onOpenChange={setDeadlineOpen}>
                  <Popover.Trigger asChild>
                    <Button id="task-deadline" type="button" variant="outline" disabled={saving}>
                      {deadline.end ? formatDeadline(deadline) : "Добавить дедлайн"}
                    </Button>
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content aria-label="Стикер «Дедлайн»" align="start" sideOffset={6} collisionPadding={10} className="z-[60] w-max max-w-[calc(100vw-20px)] max-h-(--radix-popover-content-available-height) overflow-y-auto rounded-lg border border-slate-200 bg-white py-2 text-sm shadow-lg">
                      <DeadlinePanel deadline={deadline} onSave={async (value) => setDeadlineDraft(value)} onClose={() => setDeadlineOpen(false)} saveLabel="Применить" />
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>
              </div>
              <div className="space-y-2">
                <Label>Исполнители</Label>
                <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                  {members.map((member) => {
                    const profile = profilesById.get(member.user_id);
                    const name = profile?.full_name || profile?.email || "Участник";
                    return (
                      <label key={member.user_id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" className="size-4 accent-blue-600" checked={taskAssigneeIds(draft).includes(member.user_id)} onChange={(event) => toggleAssignee(member.user_id, event.target.checked)} />
                        <AssigneeAvatar userId={member.user_id} profile={profile} className="size-5 text-[9px]" />
                        <span className="truncate">{name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-2">
                <Label>Ответственный</Label>
                <Select value={draft.responsible_id ?? "none"} onValueChange={(value) => setDraft({ ...draft, responsible_id: value === "none" ? null : value })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Не назначен</SelectItem>
                    {members.map((member) => {
                      const profile = profilesById.get(member.user_id);
                      return <SelectItem key={member.user_id} value={member.user_id}>{profile?.full_name || profile?.email || "Участник"}</SelectItem>;
                    })}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="flex items-center justify-between gap-3">
              <Button type="button" variant="destructive" onClick={removeTask}><Trash2 className="h-4 w-4" /> Удалить</Button>
              <Button disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} Сохранить</Button>
            </div>
          </form>

          <aside className="flex min-h-80 flex-col rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="mb-3 flex items-center gap-2 font-semibold"><MessageSquare className="h-4 w-4" /> Комментарии</h3>
            <div className="mb-4 flex-1 space-y-3 overflow-y-auto">
              {comments.length === 0 ? <p className="text-sm text-slate-500">Пока нет комментариев.</p> : comments.map((comment) => {
                const profile = profilesById.get(comment.user_id);
                return (
                  <div key={comment.id} className="rounded-lg bg-white p-3 shadow-sm">
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{profile?.full_name || profile?.email || "Участник"}</span>
                      <span>{new Date(comment.created_at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-5">{comment.content}</p>
                    {comment.attachments?.map((file, index) => <a key={index} href={file.dataUrl} download={file.name} className="mt-1 block truncate text-xs text-blue-700 underline">{file.name}</a>)}
                  </div>
                );
              })}
            </div>
            <form onSubmit={addComment} className="space-y-2">
              <Textarea value={commentText} onChange={(event) => setCommentText(event.target.value)} placeholder="Написать комментарий..." className="min-h-20 bg-white" />
              <Button className="w-full" variant="secondary">Отправить</Button>
            </form>
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}
