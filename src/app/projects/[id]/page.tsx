"use client";

import { DragEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, CalendarDays, Link2, Loader2, MessageSquare, MoreHorizontal, Plus, Trash2, UserPlus } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useRequireAuth } from "@/lib/use-auth";
import { formatDate, initials } from "@/lib/utils";
import { priorityLabels, priorityStyles, type BoardColumn, type Priority, type Profile, type Project, type ProjectMember, type Task, type TaskComment } from "@/lib/types";

async function apiJson<T = Record<string, unknown>>(response: Response, fallback: string): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? fallback);
  return data as T;
}

export default function ProjectBoardPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const projectId = params.id;
  const { user, loading } = useRequireAuth();
  const [project, setProject] = useState<Project | null>(null);
  const [columns, setColumns] = useState<BoardColumn[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newColumnTitle, setNewColumnTitle] = useState("");
  const [newTaskTitles, setNewTaskTitles] = useState<Record<string, string>>({});
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [realtimeTick, setRealtimeTick] = useState(0);
  const openedLinkedTask = useRef(false);

  const profilesById = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);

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
      }>(response, "Не удалось загрузить проект");
      setProject(data.project);
      setColumns(data.columns ?? []);
      setTasks(data.tasks ?? []);
      if (!openedLinkedTask.current) {
        const linkedTaskId = new URLSearchParams(window.location.search).get("task");
        const linkedTask = (data.tasks ?? []).find((task) => task.id === linkedTaskId);
        if (linkedTask) {
          openedLinkedTask.current = true;
          setSelectedTask(linkedTask);
        }
      }
      setMembers(data.members ?? []);
      setProfiles(data.profiles ?? []);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Не удалось загрузить проект");
    } finally {
      setDataLoading(false);
    }
  }, [user, projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- начальная загрузка данных с сервера
    if (user) void loadBoard();
  }, [user, loadBoard]);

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

  async function updateTask(taskId: string, patch: { title?: string; color?: string }) {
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

  async function copyTaskLink(taskId: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/projects/${projectId}?task=${taskId}`);
      setNotice("Ссылка на задачу скопирована.");
    } catch {
      setError("Не удалось скопировать ссылку автоматически.");
    }
  }

  async function deleteColumn(columnId: string) {
    if (!window.confirm("Удалить колонку вместе со всеми задачами внутри?")) return;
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

  async function createTask(event: FormEvent, column: BoardColumn) {
    event.preventDefault();
    const title = (newTaskTitles[column.id] ?? "").trim();
    if (!title) return;
    try {
      const response = await fetch(`/api/projects/${projectId}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, columnId: column.id }),
      });
      const data = await apiJson<{ task: Task }>(response, "Не удалось создать задачу");
      setNewTaskTitles((current) => ({ ...current, [column.id]: "" }));
      setTasks((current) => [...current, data.task]);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Не удалось создать задачу");
    }
  }

  function onTaskDragStart(event: DragEvent<HTMLDivElement>, taskId: string) {
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  }

  async function onColumnDrop(event: DragEvent<HTMLElement>, targetColumn: BoardColumn) {
    event.preventDefault();
    const taskId = event.dataTransfer.getData("text/plain");
    const task = tasks.find((item) => item.id === taskId);
    if (!task || task.column_id === targetColumn.id) return;

    const targetPosition = tasks.filter((item) => item.column_id === targetColumn.id).length;
    const previousTasks = tasks;
    setTasks((current) => current.map((item) => item.id === taskId ? { ...item, column_id: targetColumn.id, position: targetPosition } : item));
    try {
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ columnId: targetColumn.id, position: targetPosition }),
      });
      await apiJson(response, "Не удалось переместить задачу");
    } catch (actionError) {
      setTasks(previousTasks);
      setError(actionError instanceof Error ? actionError.message : "Не удалось переместить задачу");
    }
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
        body: JSON.stringify({ email: inviteEmail.trim().toLowerCase() }),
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

  return (
    <AppShell user={user} activeProjectId={project?.id}>
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-[#155e7d] via-[#23799d] to-[#17485f]">
      <div className="border-b border-white/10 bg-[#17262f]/90 text-white backdrop-blur">
        <div className="flex flex-col gap-3 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button asChild variant="ghost" size="icon"><Link href="/dashboard"><ArrowLeft className="h-4 w-4" /></Link></Button>
            <div className="h-10 w-2 rounded-full" style={{ backgroundColor: project?.color ?? "#cbd5e1" }} />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold tracking-tight">{project?.name ?? "Проект"}</h1>
              <p className="truncate text-sm text-slate-300">{project?.description || "Kanban-доска проекта"}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="mr-1 flex -space-x-2">
              {members.slice(0, 5).map((member) => {
                const profile = profilesById.get(member.user_id);
                const name = profile?.full_name || profile?.email || "Участник";
                return <Avatar key={member.user_id} className="border-2 border-white"><AvatarFallback>{initials(name, profile?.email)}</AvatarFallback></Avatar>;
              })}
            </div>
            <Button variant="outline" size="sm" onClick={() => setInviteOpen(true)}><UserPlus className="h-4 w-4" /> Пригласить</Button>
            {isOwner && <Button variant="ghost" size="sm" onClick={deleteProject}><Trash2 className="h-4 w-4 text-red-600" /></Button>}
          </div>
        </div>
      </div>

      <main className="flex-1 overflow-x-auto px-4 py-5 md:px-6">
        {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {notice && <div className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">{notice}</div>}

        {dataLoading ? (
          <div className="flex justify-center py-16 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Загружаем доску...</div>
        ) : (
          <div className="flex min-h-[calc(100vh-12rem)] items-start gap-4 pb-6">
            {columns.map((column) => {
              const columnTasks = tasks.filter((task) => task.column_id === column.id).sort((a, b) => a.position - b.position);
              return (
                <section
                  key={column.id}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => onColumnDrop(event, column)}
                  style={{ backgroundColor: `${column.color}22` }}
                  className="flex w-80 shrink-0 flex-col rounded-2xl bg-slate-100/90 p-3 shadow-inner backdrop-blur-sm"
                >
                  <div className="mb-3 flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: column.color }} />
                      <h2 className="font-semibold">{column.title}</h2>
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs text-slate-500">{columnTasks.length}</span>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-4 w-4 text-slate-500" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuItem onSelect={() => {
                          const title = window.prompt("Новое название колонки", column.title)?.trim();
                          if (title) void updateColumn(column, { title });
                        }}>Переименовать</DropdownMenuItem>
                        <div className="px-2 py-2">
                          <p className="mb-2 text-xs font-medium text-slate-500">Цвет колонки</p>
                          <div className="grid grid-cols-6 gap-1.5">
                            {["#e2e8f0", "#bfdbfe", "#bbf7d0", "#fef08a", "#fed7aa", "#fecaca"].map((color) => (
                              <DropdownMenuItem asChild key={color}><button type="button" aria-label={`Цвет ${color}`} className="h-5 w-5 rounded-full border border-slate-300" style={{ backgroundColor: color }} onClick={() => void updateColumn(column, { color })} /></DropdownMenuItem>
                            ))}
                          </div>
                        </div>
                        <DropdownMenuItem className="text-red-600 focus:text-red-700" onSelect={() => void deleteColumn(column.id)}>Удалить</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  <div className="flex flex-1 flex-col gap-2">
                    {columnTasks.map((task) => {
                      const assignee = task.assignee_id ? profilesById.get(task.assignee_id) : null;
                      return (
                        <div
                          key={task.id}
                          draggable
                          onDragStart={(event) => onTaskDragStart(event, task.id)}
                          onClick={() => setSelectedTask(task)}
                          style={{ backgroundColor: task.color }}
                          className="cursor-grab rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md active:cursor-grabbing"
                        >
                          <div className="mb-2 flex items-start justify-between gap-2">
                            <h3 className="min-w-0 flex-1 text-sm font-medium leading-5">{task.title}</h3>
                            <div className="flex shrink-0 items-start gap-1" onClick={(event) => event.stopPropagation()}>
                              <Badge className={priorityStyles[task.priority]}>{priorityLabels[task.priority]}</Badge>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon" className="h-6 w-6"><MoreHorizontal className="h-3.5 w-3.5" /></Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-56">
                                  <DropdownMenuItem onSelect={() => {
                                    const title = window.prompt("Новое название задачи", task.title)?.trim();
                                    if (title) void updateTask(task.id, { title });
                                  }}>Переименовать</DropdownMenuItem>
                                  <DropdownMenuItem onSelect={() => void copyTaskLink(task.id)}><Link2 className="mr-2 h-4 w-4" /> Копировать ссылку</DropdownMenuItem>
                                  <div className="px-2 py-2">
                                    <p className="mb-2 text-xs font-medium text-slate-500">Цвет задачи</p>
                                    <div className="grid grid-cols-8 gap-1.5">
                                      {["#ffffff", "#dbeafe", "#dcfce7", "#fef9c3", "#ffedd5", "#fee2e2", "#f3e8ff", "#e0f2fe"].map((color) => (
                                        <DropdownMenuItem asChild key={color}><button type="button" aria-label={`Цвет ${color}`} className="h-5 w-5 rounded-full border border-slate-300" style={{ backgroundColor: color }} onClick={() => void updateTask(task.id, { color })} /></DropdownMenuItem>
                                      ))}
                                    </div>
                                  </div>
                                  <DropdownMenuItem className="text-red-600 focus:text-red-700" onSelect={() => void deleteTaskFromBoard(task.id)}>Удалить</DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>
                          {task.description && <p className="mb-3 line-clamp-2 text-xs leading-5 text-slate-500">{task.description}</p>}
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{formatDate(task.due_date)}</span>
                            {assignee ? (
                              <Avatar className="h-6 w-6"><AvatarFallback className="text-[10px]">{initials(assignee.full_name, assignee.email)}</AvatarFallback></Avatar>
                            ) : (
                              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-slate-300 text-[10px]">?</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <form onSubmit={(event) => createTask(event, column)} className="mt-3 flex gap-2">
                    <Input
                      value={newTaskTitles[column.id] ?? ""}
                      onChange={(event) => setNewTaskTitles((current) => ({ ...current, [column.id]: event.target.value }))}
                      placeholder="Новая задача"
                      className="h-9 bg-white"
                    />
                    <Button size="icon" className="h-9 w-9 shrink-0" variant="secondary"><Plus className="h-4 w-4" /></Button>
                  </form>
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

      <Dialog open={inviteOpen} onOpenChange={(open) => {
        setInviteOpen(open);
        if (!open) {
          setInviteEmail("");
          setInviteUrl(null);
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
                setInviteEmail(event.target.value);
                setInviteUrl(null);
              }} required placeholder="colleague@example.com" />
            </div>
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

  async function saveTask(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError(null);
    const payload: Record<string, unknown> = {};
    if (draft.title !== initialTask.title) payload.title = draft.title;
    if ((draft.description || null) !== initialTask.description) payload.description = draft.description || null;
    if (draft.priority !== initialTask.priority) payload.priority = draft.priority;
    if ((draft.due_date || null) !== initialTask.due_date) payload.dueDate = draft.due_date || null;
    if ((draft.assignee_id || null) !== initialTask.assignee_id) payload.assigneeId = draft.assignee_id || null;
    if ((draft.responsible_id || null) !== initialTask.responsible_id) payload.responsibleId = draft.responsible_id || null;
    if (draft.column_id !== initialTask.column_id) payload.columnId = draft.column_id;
    try {
      const response = await fetch(`/api/tasks/${draft.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await apiJson<{ task: Task }>(response, "Не удалось сохранить задачу");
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
                <Select value={draft.priority} onValueChange={(value) => setDraft({ ...draft, priority: value as Priority })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(priorityLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Срок</Label>
                <Input type="date" value={draft.due_date ?? ""} onChange={(event) => setDraft({ ...draft, due_date: event.target.value || null })} />
              </div>
              <div className="space-y-2">
                <Label>Исполнитель</Label>
                <Select value={draft.assignee_id ?? "none"} onValueChange={(value) => setDraft({ ...draft, assignee_id: value === "none" ? null : value })}>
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
