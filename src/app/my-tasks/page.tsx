"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, Loader2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useRequireAuth } from "@/lib/use-auth";
import { formatDeadline } from "@/lib/deadlines";
import { priorityLabels, priorityStyles, type Task } from "@/lib/types";

type MyTask = Task & { project_name: string; project_color: string; column_title: string; is_responsible: boolean };

export default function MyTasksPage() {
  const { user, loading } = useRequireAuth();
  const [tasks, setTasks] = useState<MyTask[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch("/api/my-tasks", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (active && response.ok) setTasks(data.tasks ?? []);
      })
      .finally(() => {
        if (active) setDataLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (loading) return <LoadingScreen label="Проверяем авторизацию..." />;
  const visibleTasks = tasks.filter((task) => !task.archived_at);
  const current = visibleTasks.filter((task) => !task.completed_at);
  const completed = visibleTasks.filter((task) => task.completed_at);

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-5xl px-4 py-8 md:px-6">
        <h1 className="text-3xl font-bold tracking-tight">Мои задачи</h1>
        <p className="mt-1 text-slate-600">Задачи, где вы исполнитель или ответственный.</p>
        {dataLoading ? <div className="flex justify-center py-16 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Загружаем задачи...</div> : (
          <div className="mt-6 space-y-6">
            {[["Входящие", current], ["Выполненные задачи", completed]].map(([title, items]) => (
              <section key={title as string}>
                <h2 className="mb-3 text-lg font-semibold">{title as string} <span className="text-sm text-slate-500">{(items as MyTask[]).length}</span></h2>
                <div className="space-y-2">
                  {(items as MyTask[]).length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-500">Задач нет.</p> : (items as MyTask[]).map((task) => (
                    <Link key={task.id} href={`/projects/${task.project_id}`}>
                      <Card className="transition-shadow hover:shadow-md" style={{ backgroundColor: task.color }}>
                        <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                          <div className="min-w-0">
                            <div className="mb-1 flex items-center gap-2 text-xs text-slate-500">
                              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: task.project_color }} />
                              {task.project_name} / {task.column_title}
                              {task.is_responsible && <span className="rounded-full bg-slate-100 px-2 py-0.5">ответственный</span>}
                            </div>
                            <p className="font-medium">{task.title}</p>
                          </div>
                          <div className="flex items-center gap-3 text-sm text-slate-500">
                            {task.due_date && <span className="flex items-center gap-1"><CalendarDays className="h-4 w-4" />{formatDeadline({ start: task.due_start_date, end: task.due_date })}</span>}
                            {task.priority && <Badge className={priorityStyles[task.priority]}>{priorityLabels[task.priority]}</Badge>}
                          </div>
                        </CardContent>
                      </Card>
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>
    </AppShell>
  );
}
