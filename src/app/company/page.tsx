"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Users } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useRequireAuth } from "@/lib/use-auth";
import type { Project } from "@/lib/types";

type ProjectWithMeta = Project & { membersCount: number; tasksCount: number };

export default function CompanyPage() {
  const { user, loading } = useRequireAuth();
  const [projects, setProjects] = useState<ProjectWithMeta[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch("/api/projects", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (active && response.ok) setProjects(data.projects ?? []);
      })
      .finally(() => {
        if (active) setDataLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (loading) return <LoadingScreen label="Проверяем авторизацию..." />;
  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-5xl px-4 py-8 md:px-6">
        <h1 className="text-3xl font-bold tracking-tight">Моя компания</h1>
        <p className="mt-1 text-slate-600">Общий список проектов и участников рабочего пространства.</p>
        {dataLoading ? <div className="flex justify-center py-16 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Загружаем компанию...</div> : (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {projects.map((project) => (
              <Link key={project.id} href={`/projects/${project.id}`}>
                <Card className="h-full transition-shadow hover:shadow-md">
                  <CardHeader>
                    <div className="mb-2 h-2 w-16 rounded-full" style={{ backgroundColor: project.color }} />
                    <CardTitle>{project.name}</CardTitle>
                    <CardDescription>{project.description || "Без описания"}</CardDescription>
                  </CardHeader>
                  <CardContent className="flex items-center gap-2 text-sm text-slate-600"><Users className="h-4 w-4" />{project.membersCount} участников · {project.tasksCount} задач</CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
        <Card className="mt-4 border-dashed"><CardContent className="p-5 text-sm text-slate-600">Отделы, должности, роли по проектам и импорт сотрудников будут добавлены следующим этапом.</CardContent></Card>
      </main>
    </AppShell>
  );
}
