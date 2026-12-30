"use client";

import { Check, Copy, Loader2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BoardColumn, BoardPublicSettings } from "@/lib/types";

type PublicSettingsResponse = { publicSettings: BoardPublicSettings; url: string | null };
async function apiJson<T>(response: Response, fallback: string): Promise<T> { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error ?? fallback); return data as T; }

export function PublicLinkSettings({ projectId, columns }: { projectId: string; columns: BoardColumn[] }) {
  const [settings, setSettings] = useState<BoardPublicSettings | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void fetch(`/api/projects/${projectId}/public-settings`, { cache: "no-store" })
      .then(async (response) => apiJson<PublicSettingsResponse>(response, "Не удалось загрузить доступ по ссылке"))
      .then((data) => { setSettings(data.publicSettings); setUrl(data.url); })
      .catch((problem) => setError(problem instanceof Error ? problem.message : "Не удалось загрузить доступ по ссылке"));
  }, [projectId]);

  async function update(patch: Record<string, unknown>) {
    if (!settings) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/public-settings`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      const data = await apiJson<PublicSettingsResponse>(response, "Не удалось сохранить доступ по ссылке");
      setSettings(data.publicSettings);
      setUrl(data.url);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить доступ по ссылке");
    } finally {
      setPending(false);
    }
  }

  async function upload(file: File) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Не удалось прочитать изображение"));
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error("Недопустимое изображение"));
        image.onload = () => {
          const scale = Math.min(1, 1920 / image.width);
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(image.width * scale);
          canvas.height = Math.round(image.height * scale);
          canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        image.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
    await update({ backgroundMode: "custom", backgroundUrl: dataUrl });
  }

  async function copy() {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  if (!settings) return <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Загружаем настройки...</div>;
  const selectClass = "h-8 rounded-md border border-slate-200 bg-white px-2 text-sm";
  const columnIds = new Set(columns.map((column) => column.id));
  const visible = new Set(settings.visible_column_ids.filter((id) => columnIds.has(id)));
  const effectiveVisible = settings.show_all_columns ? new Set(columns.map((column) => column.id)) : visible;

  return <div className="max-w-2xl space-y-5">
    <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="size-4 accent-blue-600" checked={settings.enabled} disabled={pending} onChange={(event) => void update({ enabled: event.target.checked })} />Включить доступ по ссылке для этой доски</label>
    <p className="text-xs text-slate-500">Будет сгенерирована ссылка, перейдя по которой можно получить гостевой доступ к доске без входа в CRM.</p>

    {settings.enabled && url && <div className="space-y-1"><Label>Ссылка на доску</Label><div className="flex gap-2"><Input readOnly value={url} onFocus={(event) => event.target.select()} /><Button type="button" variant="outline" onClick={() => void copy()}>{copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Скопировано" : "Копировать"}</Button></div></div>}

    <section className="space-y-2">
      <h4 className="text-sm font-semibold">Права доступа по ссылке</h4>
      <p className="text-sm text-slate-600">Просмотр доски разрешён всем, у кого есть ссылка.</p>
      <label className="flex items-center gap-2 text-sm text-slate-400"><input type="checkbox" className="size-4" disabled />Разрешить комментирование в чате <span className="rounded bg-slate-100 px-1 text-xs">скоро</span></label>
      <label className="flex items-center gap-2 text-sm text-slate-400"><input type="checkbox" className="size-4" disabled />Разрешить создание задач <span className="rounded bg-slate-100 px-1 text-xs">скоро</span></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-blue-600" checked={settings.show_all_columns} disabled={pending} onChange={(event) => void update({ showAllColumns: event.target.checked, ...(event.target.checked ? {} : { visibleColumnIds: columns.map((column) => column.id) }) })} />Показывать все колонки в доске</label>
      {!settings.show_all_columns && <div className="ml-6 grid max-w-lg gap-1 rounded-lg border border-slate-200 p-2 sm:grid-cols-2">{columns.map((column) => {
        const checked = effectiveVisible.has(column.id);
        const last = checked && effectiveVisible.size === 1;
        return <label key={column.id} className="flex items-center gap-2 text-sm" title={last ? "Должна остаться хотя бы одна колонка" : undefined}><input type="checkbox" className="size-4 accent-blue-600" checked={checked} disabled={pending || last} onChange={(event) => {
          const next = new Set(effectiveVisible);
          if (event.target.checked) next.add(column.id); else next.delete(column.id);
          void update({ visibleColumnIds: [...next] });
        }} />{column.title}</label>;
      })}</div>}
    </section>

    <section className="space-y-2">
      <h4 className="text-sm font-semibold">Фон открытой доски</h4>
      <select className={selectClass} value={settings.background_mode} disabled={pending} onChange={(event) => {
        const mode = event.target.value as BoardPublicSettings["background_mode"];
        if (mode === "custom") fileInputRef.current?.click(); else void update({ backgroundMode: mode });
      }}>
        <option value="project">Как у доски проекта</option>
        <option value="none">Без фона</option>
        <option value="custom">Загруженное изображение</option>
      </select>
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void upload(file).catch((problem) => setError(problem instanceof Error ? problem.message : "Не удалось загрузить фон"));
      }} />
      {settings.background_mode === "custom" && <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => fileInputRef.current?.click()}><Upload className="size-4" /> Заменить изображение</Button>}
    </section>

    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label>Тема отображения доски</Label><select className={`${selectClass} w-full`} value={settings.theme} disabled={pending} onChange={(event) => void update({ theme: event.target.value })}><option value="light">Светлая тема</option><option value="dark">Тёмная тема</option></select></div>
      <div className="space-y-1"><Label>Язык интерфейса доски</Label><select className={`${selectClass} w-full`} value={settings.language} disabled={pending} onChange={(event) => void update({ language: event.target.value })}><option value="ru">Русский</option><option value="en">Английский</option></select></div>
    </div>
    {pending && <p className="flex items-center gap-1 text-xs text-slate-500"><Loader2 className="size-3 animate-spin" /> Сохраняем...</p>}
    {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
  </div>;
}
