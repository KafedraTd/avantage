"use client";

import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, Building2, FolderKanban, ListTodo, LogOut, MessageSquare, Newspaper, UserRound } from "lucide-react";
import { DeadlineReminders } from "@/components/deadline-reminders";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import type { Profile, Project } from "@/lib/types";
import { cn, initials } from "@/lib/utils";

function NavLink({ href, icon: Icon, children, active }: { href: string; icon: typeof UserRound; children: ReactNode; active?: boolean }) {
  return (
    <Link href={href} className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950", active && "bg-blue-50 text-blue-700")}>
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{children}</span>
    </Link>
  );
}

export function AppShell({ user, children, activeProjectId }: { user: Profile | null; children: ReactNode; activeProjectId?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [projects, setProjects] = useState<Project[]>([]);
  const displayName = user?.full_name || user?.email || "Пользователь";

  useEffect(() => {
    let active = true;
    fetch("/api/projects", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json().catch(() => ({}));
        if (active) setProjects(data.projects ?? []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#f5f8fa]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-slate-300 bg-white/95 text-slate-700 shadow-sm md:flex">
        <div className="border-b border-slate-200 p-4">
          <Link href="/profile" className="flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-slate-100">
            <Avatar className="h-9 w-9 bg-amber-500 text-slate-950">
              <AvatarFallback>{initials(displayName, user?.email)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">Мой профиль</p>
              <p className="truncate text-xs text-slate-500">{displayName}</p>
            </div>
          </Link>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          <NavLink href="/my-tasks" icon={ListTodo} active={pathname === "/my-tasks"}>Мои задачи</NavLink>
          <NavLink href="/company" icon={Building2} active={pathname === "/company"}>Моя компания</NavLink>
          <div className="px-3 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">Проекты</div>
          <NavLink href="/dashboard" icon={FolderKanban} active={pathname === "/dashboard"}>Все проекты</NavLink>
          {projects.map((project) => (
            <Link key={project.id} href={`/projects/${project.id}`} className={cn("ml-4 flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950", activeProjectId === project.id && "bg-blue-50 text-blue-700")}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: project.color }} />
              <span className="truncate">{project.name}</span>
            </Link>
          ))}
        </nav>

        <div className="space-y-1 border-t border-slate-200 p-3 text-slate-500">
          <div className="flex items-center gap-3 px-3 py-2 text-sm"><MessageSquare className="h-4 w-4" /> Мессенджер <span className="ml-auto text-[10px]">скоро</span></div>
          <div className="flex items-center gap-3 px-3 py-2 text-sm"><Newspaper className="h-4 w-4" /> Лента событий <span className="ml-auto text-[10px]">скоро</span></div>
          <div className="flex items-center gap-3 px-3 py-2 text-sm"><BarChart3 className="h-4 w-4" /> Отчёты <span className="ml-auto text-[10px]">скоро</span></div>
          <Button variant="ghost" className="mt-2 w-full justify-start text-slate-600 hover:bg-slate-100 hover:text-slate-950" onClick={signOut}>
            <LogOut className="h-4 w-4" /> Выйти
          </Button>
        </div>
      </aside>
      <div className="min-h-screen md:pl-60">{children}</div>
      {user && <DeadlineReminders key={user.id} />}
    </div>
  );
}
