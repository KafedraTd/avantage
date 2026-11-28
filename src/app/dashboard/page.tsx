"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, FolderKanban, Loader2, Plus, Users } from "lucide-react";
import { AppHeader } from "@/components/layout/app-header";
import { EnvWarning } from "@/components/env-warning";
import { LoadingScreen } from "@/components/loading-screen";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useRequireAuth } from "@/lib/use-auth";
import { isSupabaseConfigured } from "@/lib/supabase";
import type { Project, ProjectMember } from "@/lib/types";

type ProjectWithMeta = Project & {
  membersCount: number;
  tasksCount: number;
};

export default function DashboardPage() {
  const { user, loading, supabase } = useRequireAuth();
  const [projects, setProjects] = useState<ProjectWithMeta[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    if (!supabase || !user) return;
    const [{ data: projectRows, error: projectsError }, { data: members }, { data: tasks }] = await Promise.all([
      supabase.from("projects").select("*").order("created_at", { ascending: false }),
      supabase.from("project_members").select("project_id,user_id"),
      supabase.from("tasks").select("id,project_id"),
    ]);
    if (projectsError) setError(projectsError.message);
    const memberCounts = new Map<string, number>();
    (members ?? []).forEach((member: Pick<ProjectMember, "project_id">) => memberCounts.set(member.project_id, (memberCounts.get(member.project_id) ?? 0) + 1));
    const taskCounts = new Map<string, number>();
    (tasks ?? []).forEach((task: { project_id: string }) => taskCounts.set(task.project_id, (taskCounts.get(task.project_id) ?? 0) + 1));
    setProjects(((projectRows ?? []) as Project[]).map((project) => ({
      ...project,
      membersCount: memberCounts.get(project.id) ?? 0,
      tasksCount: taskCounts.get(project.id) ?? 0,
    })));
    setDataLoading(false);
  }, [supabase, user]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- начальная загрузка внешних данных Supabase
    if (user) void loadProjects();
  }, [user, loadProjects]);

  async function createProject(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !user) return;
    setCreating(true);
    setError(null);

    const colors = ["#2563eb", "#7c3aed", "#059669", "#ea580c", "#dc2626"];
    const { data: project, error: projectError } = await supabase
      .from("projects")
      .insert({ name, description: description || null, owner_id: user.id, color: colors[Math.floor(Math.random() * colors.length)] })
      .select()
      .single();

    if (projectError || !project) {
      setError(projectError?.message ?? "Не удалось создать проект");
      setCreating(false);
      return;
    }

    const { error: memberError } = await supabase.from("project_members").insert({ project_id: project.id, user_id: user.id, role: "owner" });
    if (!memberError) {
      await supabase.from("columns").insert([
        { project_id: project.id, title: "Сделать", position: 0, color: "#64748b" },
        { project_id: project.id, title: "В работе", position: 1, color: "#2563eb" },
        { project_id: project.id, title: "На проверке", position: 2, color: "#d97706" },
        { project_id: project.id, title: "Готово", position: 3, color: "#059669" },
      ]);
    }

    setCreating(false);
    if (memberError) {
      setError(memberError.message);
      return;
    }
    setName("");
    setDescription("");
    setCreateOpen(false);
    await loadProjects();
  }

  const totals = useMemo(() => ({
    projects: projects.length,
    tasks: projects.reduce((sum, project) => sum + project.tasksCount, 0),
    members: projects.reduce((sum, project) => sum + project.membersCount, 0),
  }), [projects]);

  if (loading) return <LoadingScreen label="Проверяем авторизацию..." />;

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader user={user} />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 md:px-6">
        {!isSupabaseConfigured() && <EnvWarning />}
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Проекты</h1>
            <p className="mt-1 text-slate-600">Рабочее пространство команды: доски, задачи и исполнители.</p>
          </div>
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button disabled={!isSupabaseConfigured()}><Plus className="h-4 w-4" /> Новый проект</Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Создать проект</DialogTitle>
                <DialogDescription>После создания будут добавлены базовые колонки Kanban.</DialogDescription>
              </DialogHeader>
              <form onSubmit={createProject} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="project-name">Название</Label>
                  <Input id="project-name" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Например: Запуск CRM" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="project-description">Описание</Label>
                  <Textarea id="project-description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Цели, контекст и ожидания команды" />
                </div>
                {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                <Button className="w-full" disabled={creating}>
                  {creating && <Loader2 className="h-4 w-4 animate-spin" />} Создать проект
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {[
            ["Проекты", totals.projects, FolderKanban],
            ["Задачи", totals.tasks, ArrowRight],
            ["Участники", totals.members, Users],
          ].map(([label, value, Icon]) => {
            const IconComponent = Icon as typeof FolderKanban;
            return (
              <Card key={label as string}>
                <CardContent className="flex items-center justify-between p-5">
                  <div>
                    <p className="text-sm text-slate-500">{label as string}</p>
                    <p className="mt-1 text-3xl font-bold">{value as number}</p>
                  </div>
                  <div className="rounded-xl bg-blue-50 p-3 text-blue-600"><IconComponent className="h-5 w-5" /></div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {dataLoading ? (
          <div className="flex justify-center py-16 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Загружаем проекты...</div>
        ) : projects.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center py-16 text-center">
              <FolderKanban className="mb-4 h-10 w-10 text-slate-400" />
              <h2 className="text-lg font-semibold">Пока нет проектов</h2>
              <p className="mt-2 max-w-md text-sm text-slate-600">Создайте первый проект — система автоматически добавит колонки «Сделать», «В работе», «На проверке» и «Готово».</p>
              <Button className="mt-5" onClick={() => setCreateOpen(true)} disabled={!isSupabaseConfigured()}><Plus className="h-4 w-4" /> Создать проект</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {projects.map((project) => (
              <Link key={project.id} href={`/projects/${project.id}`}>
                <Card className="h-full transition-all hover:-translate-y-0.5 hover:shadow-md">
                  <CardHeader>
                    <div className="mb-2 h-2 w-16 rounded-full" style={{ backgroundColor: project.color }} />
                    <CardTitle>{project.name}</CardTitle>
                    <CardDescription className="line-clamp-2">{project.description || "Без описания"}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center gap-4 text-sm text-slate-600">
                      <span>{project.tasksCount} задач</span>
                      <span>{project.membersCount} участников</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
