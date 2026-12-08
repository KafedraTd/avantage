"use client";

import { ArrowLeft, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { StickerChip } from "@/components/sticker-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BoardColumn, Profile, Project, ProjectMember, Sticker, TaskTransferRule } from "@/lib/types";

type OptionProject = { project: Project; columns: BoardColumn[]; stickers: Sticker[]; members: ProjectMember[]; profiles: Profile[] };
type Draft = {
  name: string; targetProjectId: string; targetColumnId: string; sourceColumnIds: string[];
  removeAssignees: boolean; removeAssigneesMode: TaskTransferRule["remove_assignees_mode"]; removeAssigneeIds: string[]; addAssigneeIds: string[];
  removeStickers: boolean; removeStickersMode: TaskTransferRule["remove_stickers_mode"]; removeStickerIds: string[]; addStickerIds: string[];
};
const emptyDraft = (projectId: string): Draft => ({ name: "", targetProjectId: projectId, targetColumnId: "", sourceColumnIds: [], removeAssignees: false, removeAssigneesMode: "all", removeAssigneeIds: [], addAssigneeIds: [], removeStickers: false, removeStickersMode: "all", removeStickerIds: [], addStickerIds: [] });
const draftFrom = (rule: TaskTransferRule | null, projectId: string): Draft => rule ? { name: rule.name, targetProjectId: rule.target_project_id, targetColumnId: rule.target_column_id, sourceColumnIds: rule.source_column_ids, removeAssignees: rule.remove_assignees, removeAssigneesMode: rule.remove_assignees_mode, removeAssigneeIds: rule.remove_assignee_ids, addAssigneeIds: rule.add_assignee_ids, removeStickers: rule.remove_stickers, removeStickersMode: rule.remove_stickers_mode, removeStickerIds: rule.remove_sticker_ids, addStickerIds: rule.add_sticker_ids } : emptyDraft(projectId);
async function apiJson<T = Record<string, unknown>>(response: Response, fallback: string): Promise<T> { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error ?? fallback); return data as T; }
function toggle(values: string[], id: string, checked: boolean) { return checked ? [...new Set([...values, id])] : values.filter((item) => item !== id); }

export function TransferRuleSettings({ projectId, rules, columns, onSaved, onDeleted }: { projectId: string; rules: TaskTransferRule[]; columns: BoardColumn[]; onSaved: (rule: TaskTransferRule) => void; onDeleted: (ruleId: string) => void }) {
  const [editing, setEditing] = useState<TaskTransferRule | "new" | null>(null);
  if (editing) return <TransferRuleEditor key={editing === "new" ? "new" : editing.id} rule={editing === "new" ? null : editing} projectId={projectId} columns={columns} onBack={() => setEditing(null)} onSaved={(rule) => { onSaved(rule); setEditing(null); }} onDeleted={(id) => { onDeleted(id); setEditing(null); }} />;
  return <div className="max-w-3xl space-y-4">
    <div className="flex items-center gap-4"><h3 className="text-sm font-semibold">Список правил для передачи задач</h3><button type="button" className="ml-auto flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700" onClick={() => setEditing("new")}><Plus className="size-4" /> Создать</button></div>
    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
      {rules.map((rule) => <button key={rule.id} type="button" className="group flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50" onClick={() => setEditing(rule)}><span className="min-w-0 flex-1 truncate text-sm">{rule.name}</span><Pencil className="size-4 text-slate-400 opacity-0 group-hover:opacity-100" /></button>)}
      {rules.length === 0 && <p className="px-3 py-6 text-sm text-slate-500">Пока нет правил. После создания на задачах выбранных колонок появится стрелка передачи.</p>}
    </div>
  </div>;
}

function TransferRuleEditor({ rule, projectId, columns, onBack, onSaved, onDeleted }: { rule: TaskTransferRule | null; projectId: string; columns: BoardColumn[]; onBack: () => void; onSaved: (rule: TaskTransferRule) => void; onDeleted: (ruleId: string) => void }) {
  const [draft, setDraft] = useState(() => draftFrom(rule, projectId));
  const [projects, setProjects] = useState<OptionProject[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { void fetch(`/api/projects/${projectId}/transfer-rules`, { cache: "no-store" }).then(async (response) => setProjects((await apiJson<{ projects: OptionProject[] }>(response, "Не удалось загрузить проекты")).projects)).catch((problem) => setError(problem instanceof Error ? problem.message : "Не удалось загрузить проекты")); }, [projectId]);
  const target = useMemo(() => projects.find((item) => item.project.id === draft.targetProjectId), [projects, draft.targetProjectId]);
  const profiles = useMemo(() => new Map((target?.profiles ?? []).map((profile) => [profile.id, profile])), [target]);
  const stickerGroups = useMemo(() => { const groups = new Map<string, Sticker[]>(); for (const sticker of target?.stickers ?? []) groups.set(sticker.group_name, [...(groups.get(sticker.group_name) ?? []), sticker]); return [...groups.entries()]; }, [target]);
  function memberList(key: "removeAssigneeIds" | "addAssigneeIds") { return <div className="ml-6 grid max-h-28 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2 sm:grid-cols-2">{target?.members.map((member) => <label key={member.user_id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-blue-600" checked={draft[key].includes(member.user_id)} onChange={(event) => setDraft({ ...draft, [key]: toggle(draft[key], member.user_id, event.target.checked) })} />{profiles.get(member.user_id)?.full_name || profiles.get(member.user_id)?.email || "Участник"}</label>)}</div>; }
  function stickerList(key: "removeStickerIds" | "addStickerIds") { return <div className="ml-6 max-h-32 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-2">{stickerGroups.map(([group, stickers]) => <div key={group}><p className="text-xs font-medium text-slate-500">{group}</p><div className="flex flex-wrap gap-2">{stickers.map((sticker) => <label key={sticker.id} className="flex items-center gap-1"><input type="checkbox" className="size-4 accent-blue-600" checked={draft[key].includes(sticker.id)} onChange={(event) => setDraft({ ...draft, [key]: toggle(draft[key], sticker.id, event.target.checked) })} /><StickerChip sticker={sticker} /></label>)}</div></div>)}</div>; }
  async function save(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const memberIds = new Set((target?.members ?? []).map((member) => member.user_id));
      const stickerIds = new Set((target?.stickers ?? []).map((sticker) => sticker.id));
      const payload = {
        ...draft,
        removeAssigneeIds: draft.removeAssigneeIds.filter((id) => memberIds.has(id)),
        addAssigneeIds: draft.addAssigneeIds.filter((id) => memberIds.has(id)),
        removeStickerIds: draft.removeStickerIds.filter((id) => stickerIds.has(id)),
        addStickerIds: draft.addStickerIds.filter((id) => stickerIds.has(id)),
      };
      const response = await fetch(rule ? `/api/transfer-rules/${rule.id}` : `/api/projects/${projectId}/transfer-rules`, { method: rule ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await apiJson<{ rule: TaskTransferRule }>(response, "Не удалось сохранить правило");
      onSaved(data.rule);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить правило");
    } finally {
      setPending(false);
    }
  }
  async function remove() { if (!rule || !window.confirm("Удалить правило передачи?")) return; setPending(true); try { await apiJson(await fetch(`/api/transfer-rules/${rule.id}`, { method: "DELETE" }), "Не удалось удалить правило"); onDeleted(rule.id); } catch (problem) { setError(problem instanceof Error ? problem.message : "Не удалось удалить правило"); } finally { setPending(false); } }
  const selectClass = "h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-sm";
  return <form onSubmit={save} className="max-w-3xl space-y-4">
    <button type="button" className="flex items-center gap-1 text-sm text-blue-600 hover:underline" onClick={onBack}><ArrowLeft className="size-4" /> Назад к списку правил</button>
    <h3 className="text-base font-semibold">{rule ? `Редактирование правила «${rule.name}»` : "Создание нового правила"}</h3>
    <div className="space-y-1"><Label>Название правила</Label><Input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} maxLength={120} required /></div>
    <div className="grid gap-2 sm:grid-cols-2"><div className="space-y-1"><Label>Проект назначения</Label><select className={selectClass} value={draft.targetProjectId} onChange={(event) => {
              const nextTarget = projects.find((item) => item.project.id === event.target.value);
              const memberIds = new Set((nextTarget?.members ?? []).map((member) => member.user_id));
              const stickerIds = new Set((nextTarget?.stickers ?? []).map((sticker) => sticker.id));
              setDraft({
                ...draft,
                targetProjectId: event.target.value,
                targetColumnId: "",
                removeAssigneeIds: draft.removeAssigneeIds.filter((id) => memberIds.has(id)),
                addAssigneeIds: draft.addAssigneeIds.filter((id) => memberIds.has(id)),
                removeStickerIds: draft.removeStickerIds.filter((id) => stickerIds.has(id)),
                addStickerIds: draft.addStickerIds.filter((id) => stickerIds.has(id)),
              });
            }}>{projects.map((item) => <option key={item.project.id} value={item.project.id}>{item.project.name}</option>)}</select></div><div className="space-y-1"><Label>Колонка назначения</Label><select className={selectClass} value={draft.targetColumnId} onChange={(event) => setDraft({ ...draft, targetColumnId: event.target.value })} required><option value="" disabled>Выберите колонку</option>{target?.columns.map((column) => <option key={column.id} value={column.id}>{column.title}</option>)}</select></div></div>
    <div className="space-y-1"><Label>Перемещение доступно из колонок</Label><div className="grid gap-1 rounded-lg border border-slate-200 p-2 sm:grid-cols-2">{columns.map((column) => {
      const all = columns.map((item) => item.id);
      const current = draft.sourceColumnIds.length === 0 ? all : draft.sourceColumnIds;
      const checked = current.includes(column.id);
      const lastSelected = checked && current.length === 1;
      return <label key={column.id} className="flex items-center gap-2 text-sm" title={lastSelected ? "Правило должно быть доступно хотя бы из одной колонки" : undefined}><input type="checkbox" className="size-4 accent-blue-600" disabled={lastSelected} checked={checked} onChange={(event) => { const next = toggle(current, column.id, event.target.checked); setDraft({ ...draft, sourceColumnIds: next.length === all.length ? [] : next }); }} />{column.title}</label>;
    })}</div><p className="text-xs text-slate-500">Если выбраны все колонки, правило доступно везде.</p></div>
    <section className="space-y-3"><h4 className="text-sm font-semibold">Действия после перемещения</h4>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-blue-600" checked={draft.removeAssignees} onChange={(event) => setDraft({ ...draft, removeAssignees: event.target.checked })} />Удалить исполнителей</label>
      {draft.removeAssignees && <select className={`${selectClass} ml-6 max-w-xs`} value={draft.removeAssigneesMode} onChange={(event) => setDraft({ ...draft, removeAssigneesMode: event.target.value as Draft["removeAssigneesMode"] })}><option value="all">Всех текущих</option><option value="all_except_actor">Всех текущих, кроме себя</option><option value="specific">Конкретных пользователей</option></select>}
      {draft.removeAssignees && draft.removeAssigneesMode === "specific" && memberList("removeAssigneeIds")}
      <div className="space-y-1"><p className="text-sm">Добавить новых исполнителей</p>{memberList("addAssigneeIds")}</div>
      <p className="text-sm text-slate-400">Отписать/подписать на чат задачи <span className="rounded bg-slate-100 px-1 text-xs">скоро</span></p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-blue-600" checked={draft.removeStickers} onChange={(event) => setDraft({ ...draft, removeStickers: event.target.checked })} />Открепить стикеры</label>
      {draft.removeStickers && <select className={`${selectClass} ml-6 max-w-xs`} value={draft.removeStickersMode} onChange={(event) => setDraft({ ...draft, removeStickersMode: event.target.value as Draft["removeStickersMode"] })}><option value="all">Все</option><option value="specific">Выбранные</option></select>}
      {draft.removeStickers && draft.removeStickersMode === "specific" && stickerList("removeStickerIds")}
      <div className="space-y-1"><p className="text-sm">Прикрепить стикеры (и состояния стикеров)</p>{stickerList("addStickerIds")}</div>
    </section>
    {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
    <div className="flex items-center justify-between gap-2">{rule ? <Button type="button" variant="destructive" disabled={pending} onClick={() => void remove()}><Trash2 className="size-4" /> Удалить</Button> : <span />}<Button disabled={pending || !target || !draft.name.trim() || !draft.targetColumnId}>{pending && <Loader2 className="size-4 animate-spin" />} {rule ? "Сохранить правило" : "Создать правило"}</Button></div>
  </form>;
}
