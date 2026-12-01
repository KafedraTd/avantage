"use client";

import { ArrowLeft, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { StickerChip } from "@/components/sticker-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { priorityLabels, type Priority, type Profile, type ProjectMember, type Sticker, type Task, type TaskTemplate } from "@/lib/types";

async function apiJson<T = Record<string, unknown>>(response: Response, fallback: string): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? fallback);
  return data as T;
}

type TemplateDraft = {
  name: string;
  description: string;
  priority: Priority | null;
  responsibleId: string | null;
  assigneeIds: string[];
  stickerIds: string[];
};

function draftFrom(template: TaskTemplate | null): TemplateDraft {
  return {
    name: template?.name ?? "",
    description: template?.description ?? "",
    priority: template?.priority ?? null,
    responsibleId: template?.responsible_id ?? null,
    assigneeIds: template?.assignee_ids ?? [],
    stickerIds: template?.sticker_ids ?? [],
  };
}

export function TaskTemplateSettings({ projectId, templates, tasks, members, profiles, stickers, onSaved, onDeleted }: {
  projectId: string;
  templates: TaskTemplate[];
  tasks: Task[];
  members: ProjectMember[];
  profiles: Profile[];
  stickers: Sticker[];
  onSaved: (template: TaskTemplate) => void;
  onDeleted: (templateId: string) => void;
}) {
  const [editing, setEditing] = useState<TaskTemplate | null | "new" | null>(null);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [sourceTaskId, setSourceTaskId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const profilesById = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);

  async function createFromTask() {
    const task = tasks.find((item) => item.id === sourceTaskId);
    if (!task) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/task-templates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: task.title.slice(0, 120), sourceTaskId: task.id }),
      });
      const data = await apiJson<{ template: TaskTemplate }>(response, "Не удалось создать шаблон");
      onSaved(data.template);
      setSourceOpen(false);
      setSourceTaskId("");
      setEditing(data.template);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось создать шаблон");
    } finally {
      setPending(false);
    }
  }

  if (editing) {
    return <TemplateEditor
      key={editing === "new" ? "new" : editing.id}
      template={editing === "new" ? null : editing}
      projectId={projectId}
      members={members}
      profilesById={profilesById}
      stickers={stickers}
      onBack={() => setEditing(null)}
      onSaved={(template) => { onSaved(template); setEditing(null); }}
      onDeleted={(id) => { onDeleted(id); setEditing(null); }}
    />;
  }

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center gap-4">
        <h3 className="text-sm font-semibold">Шаблоны задач</h3>
        <button type="button" className="ml-auto flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700" onClick={() => setEditing("new")}><Plus className="size-4" /> Создать</button>
        <button type="button" className="text-sm text-blue-600 hover:text-blue-700" onClick={() => setSourceOpen((current) => !current)}>Из существующей задачи</button>
      </div>
      {sourceOpen && (
        <div className="flex max-w-xl items-center gap-2 rounded-lg border border-slate-200 p-2">
          <Select value={sourceTaskId} onValueChange={setSourceTaskId}>
            <SelectTrigger aria-label="Исходная задача" className="h-8"><SelectValue placeholder="Выберите задачу" /></SelectTrigger>
            <SelectContent>{tasks.filter((task) => !task.archived_at).map((task) => <SelectItem key={task.id} value={task.id}>{task.title}</SelectItem>)}</SelectContent>
          </Select>
          <Button type="button" size="sm" disabled={pending || !sourceTaskId} onClick={() => void createFromTask()}>Создать</Button>
        </div>
      )}
      {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {templates.map((template) => (
          <button key={template.id} type="button" className="group flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50" onClick={() => setEditing(template)}>
            <span className="min-w-0 flex-1 truncate text-sm">{template.name}</span>
            <Pencil className="size-4 text-slate-400 opacity-0 group-hover:opacity-100" />
          </button>
        ))}
        {templates.length === 0 && <p className="px-3 py-6 text-sm text-slate-500">Пока нет шаблонов. Создайте шаблон вручную или из существующей задачи.</p>}
      </div>
    </div>
  );
}

function TemplateEditor({ template, projectId, members, profilesById, stickers, onBack, onSaved, onDeleted }: {
  template: TaskTemplate | null;
  projectId: string;
  members: ProjectMember[];
  profilesById: Map<string, Profile>;
  stickers: Sticker[];
  onBack: () => void;
  onSaved: (template: TaskTemplate) => void;
  onDeleted: (templateId: string) => void;
}) {
  const [draft, setDraft] = useState(() => draftFrom(template));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const groups = useMemo(() => {
    const result = new Map<string, Sticker[]>();
    for (const sticker of stickers) result.set(sticker.group_name, [...(result.get(sticker.group_name) ?? []), sticker]);
    return [...result.entries()];
  }, [stickers]);

  function toggleId(key: "assigneeIds" | "stickerIds", id: string, checked: boolean, groupName?: string) {
    setDraft((current) => {
      let values = key === "stickerIds" && groupName
        ? current.stickerIds.filter((stickerId) => !groups.find(([name]) => name === groupName)?.[1].some((sticker) => sticker.id === stickerId))
        : current[key];
      values = checked ? [...new Set([...values, id])] : values.filter((item) => item !== id);
      return { ...current, [key]: values };
    });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft.name.trim()) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(template ? `/api/task-templates/${template.id}` : `/api/projects/${projectId}/task-templates`, {
        method: template ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.name.trim(),
          description: draft.description.trim() || null,
          priority: draft.priority,
          responsibleId: draft.responsibleId,
          assigneeIds: draft.assigneeIds,
          stickerIds: draft.stickerIds,
        }),
      });
      const data = await apiJson<{ template: TaskTemplate }>(response, "Не удалось сохранить шаблон");
      onSaved(data.template);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить шаблон");
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!template || !window.confirm("Удалить шаблон задачи? Существующие задачи не изменятся.")) return;
    setPending(true);
    try {
      const response = await fetch(`/api/task-templates/${template.id}`, { method: "DELETE" });
      await apiJson(response, "Не удалось удалить шаблон");
      onDeleted(template.id);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось удалить шаблон");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={save} className="max-w-3xl space-y-5">
      <button type="button" className="flex items-center gap-1 text-sm text-blue-600 hover:underline" onClick={onBack}><ArrowLeft className="size-4" /> Назад к списку шаблонов</button>
      <h3 className="text-base font-semibold">{template ? `Редактирование шаблона «${template.name}»` : "Создание шаблона"}</h3>
      <div className="space-y-2">
        <Label>Название шаблона</Label>
        <Input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} maxLength={120} required />
      </div>
      <section className="space-y-3">
        <h4 className="text-sm font-semibold">Авторы и исполнители</h4>
        <div className="space-y-2">
          <Label>Исполнители</Label>
          <div className="grid max-h-36 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2 sm:grid-cols-2">
            {members.map((member) => {
              const profile = profilesById.get(member.user_id);
              return <label key={member.user_id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50"><input type="checkbox" className="size-4 accent-blue-600" checked={draft.assigneeIds.includes(member.user_id)} onChange={(event) => toggleId("assigneeIds", member.user_id, event.target.checked)} /><span className="truncate">{profile?.full_name || profile?.email || "Участник"}</span></label>;
            })}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Ответственный</Label>
            <Select value={draft.responsibleId ?? "none"} onValueChange={(value) => setDraft({ ...draft, responsibleId: value === "none" ? null : value })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">Не назначен</SelectItem>{members.map((member) => <SelectItem key={member.user_id} value={member.user_id}>{profilesById.get(member.user_id)?.full_name || profilesById.get(member.user_id)?.email || "Участник"}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Приоритет</Label>
            <Select value={draft.priority ?? "none"} onValueChange={(value) => setDraft({ ...draft, priority: value === "none" ? null : value as Priority })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">Без приоритета</SelectItem>{Object.entries(priorityLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
      </section>
      <section className="space-y-2">
        <h4 className="text-sm font-semibold">Стикеры</h4>
        {groups.map(([group, options]) => (
          <div key={group} className="rounded-lg border border-slate-200 p-2">
            <p className="mb-1 text-xs font-medium text-slate-500">{group}</p>
            <div className="flex flex-wrap gap-2">
              {options.map((sticker) => <label key={sticker.id} className="flex cursor-pointer items-center gap-1"><input type="checkbox" className="size-4 accent-blue-600" checked={draft.stickerIds.includes(sticker.id)} onChange={(event) => toggleId("stickerIds", sticker.id, event.target.checked, group)} /><StickerChip sticker={sticker} /></label>)}
            </div>
          </div>
        ))}
      </section>
      <div className="space-y-2">
        <Label>Описание</Label>
        <Textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Описание, которое будет добавлено в задачу" />
      </div>
      <section className="space-y-1 text-sm text-slate-500">
        <p>Подзадачи <span className="rounded bg-slate-100 px-1 text-xs">скоро</span></p>
        <p>Чеклисты <span className="rounded bg-slate-100 px-1 text-xs">скоро</span></p>
        <p>Участники чата <span className="rounded bg-slate-100 px-1 text-xs">скоро</span></p>
      </section>
      {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      <div className="flex items-center justify-between gap-2">
        {template ? <Button type="button" variant="destructive" disabled={pending} onClick={() => void remove()}><Trash2 className="size-4" /> Удалить</Button> : <span />}
        <Button disabled={pending || !draft.name.trim()}>{pending && <Loader2 className="size-4 animate-spin" />} Сохранить шаблон</Button>
      </div>
    </form>
  );
}
