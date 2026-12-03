"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, BookOpen, Building2, Folder, FolderKanban, FolderPlus, ListTodo, LogOut, MessageSquare, Newspaper, Pencil, Plus, UserRound } from "lucide-react";
import { DeadlineReminders } from "@/components/deadline-reminders";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { Profile, Project, ProjectFolder } from "@/lib/types";
import { cn, initials } from "@/lib/utils";

function NavLink({ href, icon: Icon, children, active }: { href: string; icon: typeof UserRound; children: ReactNode; active?: boolean }) {
  return (
    <Link href={href} className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950", active && "bg-blue-50 text-blue-700")}>
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{children}</span>
    </Link>
  );
}

function InlineCreateInput({ placeholder, label, onCreate, onClose }: { placeholder: string; label: string; onCreate: (name: string) => Promise<void>; onClose: () => void }) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const finished = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, []);

  function finish(save: boolean) {
    if (finished.current) return;
    finished.current = true;
    if (save && value.trim()) void onCreate(value.trim());
    onClose();
  }

  return (
    <Input
      ref={inputRef}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      maxLength={120}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") finish(true);
        if (event.key === "Escape") finish(false);
      }}
      className="ml-4 h-8 w-[calc(100%-1rem)] text-sm"
    />
  );
}

function InlineRenameInput({ initialValue, label, onSave, onClose }: { initialValue: string; label: string; onSave: (name: string) => Promise<void>; onClose: () => void }) {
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
    const next = value.trim();
    if (save && next && next !== initialValue) void onSave(next);
    onClose();
  }

  return (
    <Input
      ref={inputRef}
      aria-label={label}
      value={value}
      maxLength={120}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") finish(true);
        if (event.key === "Escape") finish(false);
      }}
      className="h-7 w-full text-sm"
    />
  );
}

export function AppShell({ user, children, activeProjectId }: { user: Profile | null; children: ReactNode; activeProjectId?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [projects, setProjects] = useState<Project[]>([]);
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const [creatingKind, setCreatingKind] = useState<"project" | "folder" | null>(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const displayName = user?.full_name || user?.email || "Пользователь";

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch("/api/projects", { cache: "no-store" }).then(async (response) => response.ok ? await response.json() as { projects?: Project[] } : {}),
      fetch("/api/project-folders", { cache: "no-store" }).then(async (response) => response.ok ? await response.json() as { folders?: ProjectFolder[] } : {}),
    ]).then(([projectData, folderData]) => {
      if (!active) return;
      setProjects(projectData.projects ?? []);
      setFolders(folderData.folders ?? []);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  async function createProject(name: string) {
    const response = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.project) setProjects((current) => [data.project, ...current]);
  }

  async function createFolder(name: string) {
    const response = await fetch("/api/project-folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.folder) setFolders((current) => [...current, data.folder]);
  }

  async function renameFolder(folderId: string, name: string) {
    const response = await fetch(`/api/project-folders/${folderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.folder) setFolders((current) => current.map((folder) => folder.id === folderId ? data.folder : folder));
  }

  async function moveProject(projectId: string, folderId: string | null) {
    const previous = projects;
    setProjects((current) => current.map((project) => project.id === projectId ? { ...project, folder_id: folderId } : project));
    const response = await fetch(`/api/projects/${projectId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folderId }),
    });
    if (!response.ok) setProjects(previous);
    setDropTarget(null);
  }

  function dropProject(event: React.DragEvent, folderId: string | null) {
    event.preventDefault();
    const projectId = event.dataTransfer.getData("text/plain");
    if (projectId) void moveProject(projectId, folderId);
  }

  function projectLink(project: Project, nested = false) {
    return (
      <Link
        key={project.id}
        href={`/projects/${project.id}`}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.setData("text/plain", project.id);
          event.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => setDropTarget(null)}
        className={cn("ml-4 flex cursor-grab items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 active:cursor-grabbing", nested && "ml-9", activeProjectId === project.id && "bg-blue-50 text-blue-700")}
      >
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: project.color }} />
        <span className="truncate">{project.name}</span>
      </Link>
    );
  }

  const rootProjects = projects.filter((project) => !project.folder_id);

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
          <div
            className={cn("rounded-lg", dropTarget === "root" && "bg-blue-50 ring-1 ring-blue-300")}
            onDragOver={(event) => {
              event.preventDefault();
              setDropTarget("root");
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropTarget(null);
            }}
            onDrop={(event) => dropProject(event, null)}
          >
            <div className="group flex items-center pr-1">
              <div className="min-w-0 flex-1"><NavLink href="/dashboard" icon={FolderKanban} active={pathname === "/dashboard"}>Все проекты</NavLink></div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" aria-label="Добавить проект или папку" className="rounded-md p-1 text-slate-500 opacity-0 transition hover:bg-slate-200 hover:text-slate-900 focus:opacity-100 focus:outline-none group-hover:opacity-100">
                    <Plus className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-52">
                  <DropdownMenuItem onSelect={() => setCreatingKind("project")}><FolderKanban className="mr-2 h-4 w-4" /> Проект с задачами</DropdownMenuItem>
                  <DropdownMenuItem disabled><BookOpen className="mr-2 h-4 w-4" /> База знаний <span className="ml-auto text-[10px] text-slate-400">скоро</span></DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setCreatingKind("folder")}><FolderPlus className="mr-2 h-4 w-4" /> Новая папка</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {creatingKind && (
              <InlineCreateInput
                label={creatingKind === "project" ? "Название нового проекта" : "Название новой папки"}
                placeholder={creatingKind === "project" ? "Название проекта" : "Название папки"}
                onCreate={creatingKind === "project" ? createProject : createFolder}
                onClose={() => setCreatingKind(null)}
              />
            )}
            {rootProjects.map((project) => projectLink(project))}
          </div>
          {folders.map((folder) => (
            <div
              key={folder.id}
              className={cn("rounded-lg", dropTarget === folder.id && "bg-blue-50 ring-1 ring-blue-300")}
              onDragOver={(event) => {
                event.preventDefault();
                setDropTarget(folder.id);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropTarget(null);
              }}
              onDrop={(event) => dropProject(event, folder.id)}
            >
              {renamingFolderId === folder.id ? (
                <div className="ml-2 px-3 py-1">
                  <InlineRenameInput initialValue={folder.name} label={`Название папки ${folder.name}`} onSave={(name) => renameFolder(folder.id, name)} onClose={() => setRenamingFolderId(null)} />
                </div>
              ) : (
                <div className="group/folder ml-2 flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600">
                  <Folder className="h-4 w-4 shrink-0" />
                  <span className="truncate">{folder.name}</span>
                  {user?.id === folder.owner_id && <button type="button" aria-label={`Переименовать папку ${folder.name}`} title="Переименовать" className="ml-auto rounded p-0.5 text-slate-500 opacity-0 transition hover:bg-slate-200 hover:text-slate-900 focus:opacity-100 group-hover/folder:opacity-100" onClick={() => setRenamingFolderId(folder.id)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </button>}
                </div>
              )}
              {projects.filter((project) => project.folder_id === folder.id).map((project) => projectLink(project, true))}
            </div>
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
