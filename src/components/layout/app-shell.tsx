"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { counterpartyColorRows } from "@/lib/color";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, BookOpen, Building2, CalendarDays, ChevronRight, Folder, FolderKanban, FolderPlus, ListTodo, LogOut, MessageSquare, Newspaper, Pencil, Plus, UserRound, Wallet, FolderOutput, Trash2} from "lucide-react";
import { DeadlineReminders } from "@/components/deadline-reminders";
import { NotificationsBell } from "@/components/notifications-bell";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { Profile, Project, ProjectFolder } from "@/lib/types";
import { cn, initials } from "@/lib/utils";

function NavLink({ href, icon: Icon, children, active, collapsed }: { href: string; icon: typeof UserRound; children: ReactNode; active?: boolean; collapsed?: boolean }) {
  return (
    <Link href={href} title={collapsed ? String(children) : undefined} className={cn("flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950", active && "bg-blue-50 text-blue-700", collapsed && "justify-center px-2")}>
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span className="truncate">{children}</span>}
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
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [hrPosition, setHrPosition] = useState("");
  const [creatingKind, setCreatingKind] = useState<"project" | "folder" | null>(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(() => typeof window !== "undefined" && window.localStorage.getItem("avantage-sidebar-collapsed") === "1");
  function toggleCollapsed() {
    setCollapsed((current) => {
      window.localStorage.setItem("avantage-sidebar-collapsed", current ? "0" : "1");
      return !current;
    });
  }
  const displayName = user?.full_name || user?.email || "Пользователь";

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch("/api/projects", { cache: "no-store" }).then(async (response) => response.ok ? await response.json() as { projects?: Project[] } : {}),
      fetch("/api/project-folders", { cache: "no-store" }).then(async (response) => response.ok ? await response.json() as { folders?: ProjectFolder[] } : {}),
      fetch("/api/auth/me", { cache: "no-store" }).then(async (response) => response.ok ? await response.json() as { user?: { hr_position?: string } } : {}).then((d) => { if (d.user?.hr_position) setHrPosition(d.user.hr_position); }),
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

  async function deleteFolder(folderId: string) {
    const response = await fetch(`/api/project-folders/${folderId}`, { method: "DELETE" });
    if (response.ok) {
      setFolders((current) => current.filter((folder) => folder.id !== folderId));
      setProjects((current) => current.map((project) => project.folder_id === folderId ? { ...project, folder_id: null } : project));
    }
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

  async function updateProjectMeta(projectId: string, patch: { name?: string; color?: string }) {
    const response = await fetch(`/api/projects/${projectId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (response.ok) {
      setProjects((current) => current.map((project) => project.id === projectId ? { ...project, ...patch } : project));
    }
  }

  function dropProject(event: React.DragEvent, folderId: string | null) {
    event.preventDefault();
    const projectId = event.dataTransfer.getData("text/plain");
    if (projectId) void moveProject(projectId, folderId);
  }

  const canRestructure = (project: Project) => user?.id === (project as unknown as { owner_id?: string }).owner_id || hrPosition === "Руководитель";

  function projectLink(project: Project, nested = false) {
    const restructurable = canRestructure(project);
    return (
      <div key={project.id} className="group/proj relative">
        <Link
          href={`/projects/${project.id}`}
          title={collapsed ? project.name : undefined}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.setData("text/plain", project.id);
            event.dataTransfer.effectAllowed = "move";
          }}
          onDragEnd={() => setDropTarget(null)}
          className={cn("ml-4 flex cursor-grab items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 active:cursor-grabbing", nested && !collapsed && "ml-9", activeProjectId === project.id && "bg-blue-50 text-blue-700", collapsed && "ml-0 justify-center px-2")}
        >
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: project.color }} />
          {!collapsed && <span className="truncate">{project.name}</span>}
        </Link>
        {!collapsed && restructurable && (
          <span className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition group-hover/proj:opacity-100">
            {nested && (
              <button type="button" aria-label={`Убрать проект ${project.name} из папки`} title="Убрать из папки" className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-900" onClick={() => void moveProject(project.id, null)}>
                <FolderOutput className="h-3.5 w-3.5" />
              </button>
            )}
            <Popover.Root>
              <Popover.Trigger asChild>
                <button type="button" aria-label={`Настройки проекта ${project.name}`} title="Название и цвет проекта" className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-900" onClick={(event) => event.stopPropagation()}>
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content align="start" sideOffset={6} className="z-[70] w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-xl" onClick={(event) => event.stopPropagation()}>
                  <p className="mb-2 text-[10px] font-semibold uppercase leading-3 text-slate-500">Название проекта</p>
                  <form className="mb-3 flex gap-1.5" onSubmit={(event) => {
                    event.preventDefault();
                    const input = event.currentTarget.elements.namedItem("project-name") as HTMLInputElement;
                    if (input.value.trim()) void updateProjectMeta(project.id, { name: input.value.trim() });
                  }}>
                    <input name="project-name" defaultValue={project.name} maxLength={120} className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 px-2 text-xs outline-none focus:border-blue-400" />
                    <button type="submit" className="h-8 cursor-pointer rounded-md bg-blue-600 px-2 text-xs font-medium text-white hover:bg-blue-700">OK</button>
                  </form>
                  <p className="mb-2 text-[10px] font-semibold uppercase leading-3 text-slate-500">Цвет проекта</p>
                  <div className="space-y-2">
                    {counterpartyColorRows.map((row, rowIdx) => (
                      <div key={rowIdx} className="flex items-center justify-between gap-1.5">
                        {row.map((color) => (
                          <Popover.Close asChild key={color}>
                            <button type="button" aria-label={`Цвет ${color}`} className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full p-1" onClick={() => void updateProjectMeta(project.id, { color })}>
                              <span className="h-4 w-4 rounded-full border border-black/10" style={{ backgroundColor: color }} />
                            </button>
                          </Popover.Close>
                        ))}
                      </div>
                    ))}
                  </div>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
            <button type="button" aria-label={`Удалить проект ${project.name}`} title="Удалить проект" className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-rose-100 hover:text-rose-700" onClick={() => setDeletingProject(project)}>
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </span>
        )}
      </div>
    );
  }

  const rootProjects = projects.filter((project) => !project.folder_id);

  return (
    <div className="min-h-screen bg-[#f5f8fa]">
      <aside suppressHydrationWarning className={cn("fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-slate-300 bg-white/95 text-slate-700 shadow-sm transition-[width] duration-200 md:flex", collapsed ? "w-14" : "w-60")}>
        <button type="button" aria-label={collapsed ? "Развернуть панель" : "Свернуть панель"} title={collapsed ? "Развернуть панель" : "Свернуть панель"} onClick={toggleCollapsed} className="absolute -right-3 top-16 z-10 grid size-6 place-items-center rounded-full border border-slate-300 bg-white text-slate-500 shadow-md transition-colors hover:text-blue-700">
          <ChevronRight className={cn("h-3.5 w-3.5 transition-transform duration-200", !collapsed && "rotate-180")} />
        </button>
        <div className="border-b border-slate-200 p-4">
          <Link href="/profile" title={collapsed ? `Мой профиль — ${displayName}` : undefined} className={cn("flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-slate-100", collapsed && "justify-center p-1")}>
            <Avatar className="h-9 w-9 bg-amber-500 text-slate-950">
              {user?.id && <AvatarImage src={`/api/users/${user.id}/avatar`} alt="" />}
              <AvatarFallback>{initials(displayName, user?.email)}</AvatarFallback>
            </Avatar>
            {!collapsed && <div className="min-w-0">
              <p className="truncate text-sm font-semibold">Мой профиль</p>
              <p className="truncate text-xs text-slate-500">{displayName}</p>
            </div>}
          </Link>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          <NavLink href="/company" icon={Building2} active={pathname === "/company"} collapsed={collapsed}>Моя компания</NavLink>
          <NavLink href="/my-tasks" icon={ListTodo} active={pathname === "/my-tasks"} collapsed={collapsed}>Мои задачи</NavLink>
          <NotificationsBell collapsed={collapsed} />
          {!collapsed && <div className="px-3 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">Проекты</div>}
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
              <div className="min-w-0 flex-1"><NavLink href="/dashboard" icon={FolderKanban} active={pathname === "/dashboard"} collapsed={collapsed}>Все проекты</NavLink></div>
              <DropdownMenu>
                {!collapsed && <DropdownMenuTrigger asChild>
                  <button type="button" aria-label="Добавить проект или папку" className="rounded-md p-1 text-slate-500 opacity-0 transition hover:bg-slate-200 hover:text-slate-900 focus:opacity-100 focus:outline-none group-hover:opacity-100">
                    <Plus className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>}
                <DropdownMenuContent align="start" className="w-52">
                  <DropdownMenuItem onSelect={() => setCreatingKind("project")}><FolderKanban className="mr-2 h-4 w-4" /> Проект с задачами</DropdownMenuItem>
                  <DropdownMenuItem disabled><BookOpen className="mr-2 h-4 w-4" /> База знаний <span className="ml-auto text-[10px] text-slate-400">скоро</span></DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setCreatingKind("folder")}><FolderPlus className="mr-2 h-4 w-4" /> Новая папка</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {creatingKind && !collapsed && (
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
              {renamingFolderId === folder.id && !collapsed ? (
                <div className="ml-2 px-3 py-1">
                  <InlineRenameInput initialValue={folder.name} label={`Название папки ${folder.name}`} onSave={(name) => renameFolder(folder.id, name)} onClose={() => setRenamingFolderId(null)} />
                </div>
              ) : collapsed ? null : (
                <div className="group/folder ml-2 flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600">
                  <Folder className="h-4 w-4 shrink-0" />
                  <span className="truncate">{folder.name}</span>
                  {user?.id === folder.owner_id && <span className="ml-auto flex items-center gap-0.5">
                    <button type="button" aria-label={`Переименовать папку ${folder.name}`} title="Переименовать" className="rounded p-0.5 text-slate-500 opacity-0 transition hover:bg-slate-200 hover:text-slate-900 focus:opacity-100 group-hover/folder:opacity-100" onClick={() => setRenamingFolderId(folder.id)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" aria-label={`Удалить папку ${folder.name}`} title="Удалить папку (проекты останутся в списке)" className="rounded p-0.5 text-slate-500 opacity-0 transition hover:bg-rose-100 hover:text-rose-700 focus:opacity-100 group-hover/folder:opacity-100" onClick={() => { if (window.confirm(`Удалить папку «${folder.name}»? Проекты из неё останутся в общем списке.`)) void deleteFolder(folder.id); }}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>}
                </div>
              )}
              {projects.filter((project) => project.folder_id === folder.id).map((project) => projectLink(project, true))}
            </div>
          ))}
          {!collapsed && <div className="px-3 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">Управление</div>}
          <NavLink href="/management/finance" icon={Wallet} active={pathname === "/management/finance"} collapsed={collapsed}>Финансы</NavLink>
          <NavLink href="/management/hr" icon={CalendarDays} active={pathname === "/management/hr"} collapsed={collapsed}>Кадры</NavLink>
        </nav>

        <div className="space-y-1 border-t border-slate-200 p-3 text-slate-500">
          <div title={collapsed ? "Мессенджер — скоро" : undefined} className={cn("flex items-center gap-3 px-3 py-2 text-sm", collapsed && "justify-center px-2")}><MessageSquare className="h-4 w-4" />{!collapsed && <>Мессенджер <span className="ml-auto text-[10px]">скоро</span></>}</div>
          <div title={collapsed ? "Лента событий — скоро" : undefined} className={cn("flex items-center gap-3 px-3 py-2 text-sm", collapsed && "justify-center px-2")}><Newspaper className="h-4 w-4" />{!collapsed && <>Лента событий <span className="ml-auto text-[10px]">скоро</span></>}</div>
          <div title={collapsed ? "Отчёты — скоро" : undefined} className={cn("flex items-center gap-3 px-3 py-2 text-sm", collapsed && "justify-center px-2")}><BarChart3 className="h-4 w-4" />{!collapsed && <>Отчёты <span className="ml-auto text-[10px]">скоро</span></>}</div>
          <Button variant="ghost" title={collapsed ? "Выйти" : undefined} className={cn("mt-2 w-full justify-start text-slate-600 hover:bg-slate-100 hover:text-slate-950", collapsed && "justify-center px-2")} onClick={signOut}>
            <LogOut className="h-4 w-4" />{!collapsed && "Выйти"}
          </Button>
        </div>
      </aside>
      <div className={cn("min-h-screen transition-[padding] duration-200", collapsed ? "md:pl-14" : "md:pl-60")}>{children}</div>
      {user && <DeadlineReminders key={user.id} />}
      {deletingProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onClick={() => { setDeletingProject(null); setDeleteConfirm(""); }}>
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <h3 className="text-sm font-semibold text-slate-900">Удалить проект «{deletingProject.name}»?</h3>
            <p className="mt-2 text-xs text-slate-600">Контрольный вопрос: все задачи, стикеры, чаты и файлы проекта будут удалены безвозвратно. Для подтверждения введите название проекта.</p>
            <input
              value={deleteConfirm}
              onChange={(event) => setDeleteConfirm(event.target.value)}
              placeholder={deletingProject.name}
              className="mt-3 h-9 w-full rounded-md border border-slate-300 px-2 text-sm"
              autoFocus
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => { setDeletingProject(null); setDeleteConfirm(""); }}>Отмена</Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={deleteConfirm.trim() !== deletingProject.name}
                onClick={async () => {
                  const response = await fetch(`/api/projects/${deletingProject.id}`, { method: "DELETE" });
                  if (response.ok) {
                    setProjects((current) => current.filter((item) => item.id !== deletingProject.id));
                    setDeletingProject(null);
                    setDeleteConfirm("");
                    if (activeProjectId === deletingProject.id) window.location.href = "/dashboard";
                  }
                }}
              >Удалить</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
