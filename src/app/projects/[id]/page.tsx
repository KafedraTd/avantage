"use client";

import { DragEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, CalendarDays, Loader2, MessageSquare, Plus, Trash2, UserPlus } from "lucide-react";
import { AppHeader } from "@/components/layout/app-header";
import { EnvWarning } from "@/components/env-warning";
import { LoadingScreen } from "@/components/loading-screen";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useRequireAuth } from "@/lib/use-auth";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { formatDate, initials } from "@/lib/utils";
import { priorityLabels, priorityStyles, type BoardColumn, type Priority, type Profile, type Project, type ProjectMember, type Task, type TaskComment } from "@/lib/types";

export default function ProjectBoardPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const projectId = params.id;
  const { user, loading, supabase } = useRequireAuth();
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
  const [notice, setNotice] = useState<string | null>(null);

  const profilesById = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);

  const loadBoard = useCallback(async () => {
    if (!supabase || !user || !projectId) return;
    const [projectResult, columnsResult, tasksResult, membersResult, profilesResult] = await Promise.all([
      supabase.from("projects").select("*").eq("id", projectId).single(),
      supabase.from("columns").select("*").eq("project_id", projectId).order("position"),
      supabase.from("tasks").select("*").eq("project_id", projectId).order("position"),
      supabase.from("project_members").select("*").eq("project_id", projectId),
      supabase.from("profiles").select("*"),
    ]);

    if (projectResult.error) setError(projectResult.error.message);
    else setError(null);

    setProject((projectResult.data ?? null) as Project | null);
    setColumns((columnsResult.data ?? []) as BoardColumn[]);
    setTasks((tasksResult.data ?? []) as Task[]);
    setMembers((membersResult.data ?? []) as ProjectMember[]);
    setProfiles((profilesResult.data ?? []) as Profile[]);
    setDataLoading(false);
  }, [supabase, user, projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- начальная загрузка внешних данных Supabase
    if (user) void loadBoard();
  }, [user, loadBoard]);

  async function addColumn(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !newColumnTitle.trim()) return;
    const title = newColumnTitle.trim();
    setNewColumnTitle("");
    const position = columns.length;
    const { data, error } = await supabase
      .from("columns")
      .insert({ project_id: projectId, title, position, color: "#64748b" })
      .select()
      .single();
    if (error) setError(error.message);
    else if (data) setColumns((current) => [...current, data as BoardColumn]);
  }

  async function deleteColumn(columnId: string) {
    if (!supabase || !window.confirm("Удалить колонку вместе со всеми задачами внутри?")) return;
    const { error } = await supabase.from("columns").delete().eq("id", columnId);
    if (error) {
      setError(error.message);
      return;
    }
    setColumns((current) => current.filter((column) => column.id !== columnId));
    setTasks((current) => current.filter((task) => task.column_id !== columnId));
  }

  async function createTask(event: FormEvent, column: BoardColumn) {
    event.preventDefault();
    if (!supabase || !user) return;
    const title = (newTaskTitles[column.id] ?? "").trim();
    if (!title) return;
    const position = tasks.filter((task) => task.column_id === column.id).length;
    const { data, error } = await supabase
      .from("tasks")
      .insert({ project_id: projectId, column_id: column.id, title, position, priority: "medium", created_by: user.id })
      .select()
      .single();
    if (error) {
      setError(error.message);
      return;
    }
    setNewTaskTitles((current) => ({ ...current, [column.id]: "" }));
    if (data) setTasks((current) => [...current, data as Task]);
  }

  function onTaskDragStart(event: DragEvent<HTMLDivElement>, taskId: string) {
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  }

  async function onColumnDrop(event: DragEvent<HTMLElement>, targetColumn: BoardColumn) {
    event.preventDefault();
    if (!supabase) return;
    const taskId = event.dataTransfer.getData("text/plain");
    const task = tasks.find((item) => item.id === taskId);
    if (!task || task.column_id === targetColumn.id) return;

    const targetPosition = tasks.filter((item) => item.column_id === targetColumn.id).length;
    const previousTasks = tasks;
    setTasks((current) => current.map((item) => item.id === taskId ? { ...item, column_id: targetColumn.id, position: targetPosition } : item));
    const { error } = await supabase.from("tasks").update({ column_id: targetColumn.id, position: targetPosition, updated_at: new Date().toISOString() }).eq("id", taskId);
    if (error) {
      setTasks(previousTasks);
      setError(error.message);
    }
  }

  async function inviteMember(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setInviteLoading(true);
    setNotice(null);
    setError(null);
    const email = inviteEmail.trim().toLowerCase();
    const { data: profileData, error: profileError } = await supabase.rpc("find_profile_by_email", { lookup_email: email }).maybeSingle();
    const profile = profileData as Profile | null;
    if (profileError || !profile) {
      setError("Пользователь с таким email не найден. Он должен сначала зарегистрироваться.");
      setInviteLoading(false);
      return;
    }
    const { error } = await supabase.from("project_members").insert({ project_id: projectId, user_id: profile.id, role: "member" });
    setInviteLoading(false);
    if (error) {
      setError(error.message.includes("duplicate") ? "Пользователь уже участник проекта" : error.message);
      return;
    }
    setInviteEmail("");
    setInviteOpen(false);
    setNotice("Участник добавлен в проект");
    await loadBoard();
  }

  async function deleteProject() {
    if (!supabase || !project || !window.confirm("Удалить проект вместе со всеми задачами? Действие необратимо.")) return;
    const { error } = await supabase.from("projects").delete().eq("id", project.id);
    if (error) setError(error.message);
    else router.push("/dashboard");
  }

  if (loading) return <LoadingScreen label="Проверяем авторизацию..." />;

  const isOwner = project?.owner_id === user?.id;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <AppHeader user={user} />
      <div className="border-b border-slate-200 bg-white">
        <div className="flex flex-col gap-3 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button asChild variant="ghost" size="icon"><Link href="/dashboard"><ArrowLeft className="h-4 w-4" /></Link></Button>
            <div className="h-10 w-2 rounded-full" style={{ backgroundColor: project?.color ?? "#cbd5e1" }} />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold tracking-tight">{project?.name ?? "Проект"}</h1>
              <p className="truncate text-sm text-slate-500">{project?.description || "Kanban-доска проекта"}</p>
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
        {!isSupabaseConfigured() && <div className="mb-4"><EnvWarning /></div>}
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
                  className="flex w-80 shrink-0 flex-col rounded-2xl bg-slate-100/90 p-3 shadow-inner"
                >
                  <div className="mb-3 flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: column.color }} />
                      <h2 className="font-semibold">{column.title}</h2>
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs text-slate-500">{columnTasks.length}</span>
                    </div>
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => deleteColumn(column.id)}><Trash2 className="h-3.5 w-3.5 text-slate-400" /></Button>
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
                          className="cursor-grab rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md active:cursor-grabbing"
                        >
                          <div className="mb-2 flex items-start justify-between gap-2">
                            <h3 className="text-sm font-medium leading-5">{task.title}</h3>
                            <Badge className={priorityStyles[task.priority]}>{priorityLabels[task.priority]}</Badge>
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

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Пригласить участника</DialogTitle>
            <DialogDescription>Пользователь должен уже иметь аккаунт в системе. В следующих итерациях можно добавить email-приглашения.</DialogDescription>
          </DialogHeader>
          <form onSubmit={inviteMember} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="invite-email">Email пользователя</Label>
              <Input id="invite-email" type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} required placeholder="colleague@example.com" />
            </div>
            <Button className="w-full" disabled={inviteLoading}>{inviteLoading && <Loader2 className="h-4 w-4 animate-spin" />} Добавить в проект</Button>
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
        currentUserId={user?.id ?? ""}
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
  );
}

function TaskDialog({
  task,
  open,
  onOpenChange,
  columns,
  members,
  profilesById,
  currentUserId,
  onSaved,
  onDeleted,
}: {
  task: Task | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  columns: BoardColumn[];
  members: ProjectMember[];
  profilesById: Map<string, Profile>;
  currentUserId: string;
  onSaved: (task: Task) => void;
  onDeleted: (taskId: string) => void;
}) {
  const supabase = getSupabase();
  const [draft, setDraft] = useState<Task | null>(task);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [commentText, setCommentText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (task && supabase) {
      supabase.from("comments").select("*").eq("task_id", task.id).order("created_at").then(({ data, error }) => {
        if (!error) setComments((data ?? []) as TaskComment[]);
      });
    }
  }, [task, supabase]);

  if (!task || !draft) return null;
  const taskId = task.id;

  async function saveTask(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !draft) return;
    setSaving(true);
    setError(null);
    const payload = {
      title: draft.title,
      description: draft.description || null,
      priority: draft.priority,
      due_date: draft.due_date || null,
      assignee_id: draft.assignee_id || null,
      column_id: draft.column_id,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase.from("tasks").update(payload).eq("id", draft.id).select().single();
    setSaving(false);
    if (error) {
      setError(error.message);
      return;
    }
    onSaved((data ?? { ...draft, ...payload }) as Task);
  }

  async function removeTask() {
    if (!supabase || !window.confirm("Удалить задачу вместе с комментариями?")) return;
    const { error } = await supabase.from("tasks").delete().eq("id", taskId);
    if (error) setError(error.message);
    else onDeleted(taskId);
  }

  async function addComment(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !commentText.trim()) return;
    const content = commentText.trim();
    setCommentText("");
    const { data, error } = await supabase.from("comments").insert({ task_id: taskId, user_id: currentUserId, content }).select().single();
    if (error) setError(error.message);
    else if (data) setComments((current) => [...current, data as TaskComment]);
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
