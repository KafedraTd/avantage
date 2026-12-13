"use client";
/* eslint-disable @next/next/no-img-element -- public board renders user-provided image data */

import { Loader2 } from "lucide-react";
import { use, useEffect, useMemo, useState } from "react";
import { StickerChip } from "@/components/sticker-icon";
import { softBackground } from "@/lib/color";
import type { BoardColumn, Profile, Sticker, Task } from "@/lib/types";

type PublicBoard = {
  project: { id: string; name: string; color: string };
  settings: { theme: "light" | "dark"; language: "ru" | "en"; background_url: string | null };
  columns: BoardColumn[];
  tasks: Task[];
  stickers: Sticker[];
  profiles: Pick<Profile, "id" | "full_name" | "avatar_url">[];
};

const text = {
  ru: { loading: "Загружаем открытую доску...", missing: "Доска не найдена или доступ отключён", publicBoard: "Открытая доска", tasks: "задач" },
  en: { loading: "Loading public board...", missing: "Board not found or link access is disabled", publicBoard: "Public board", tasks: "tasks" },
};

export default function PublicBoardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [board, setBoard] = useState<PublicBoard | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void fetch(`/api/public/boards/${token}`, { cache: "no-store" }).then(async (response) => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "not found");
      setBoard(data);
    }).catch((problem) => setError(problem instanceof Error ? problem.message : "not found"));
  }, [token]);

  const stickers = useMemo(() => new Map((board?.stickers ?? []).map((sticker) => [sticker.id, sticker])), [board]);
  const profiles = useMemo(() => new Map((board?.profiles ?? []).map((profile) => [profile.id, profile])), [board]);
  const language = board?.settings.language ?? "ru";
  const t = text[language];
  const dark = board?.settings.theme === "dark";

  if (error) return <main className="grid min-h-screen place-items-center bg-slate-100 p-6 text-slate-700">{error}</main>;
  if (!board) return <main className="grid min-h-screen place-items-center bg-slate-100 p-6 text-slate-500"><Loader2 className="mr-2 size-5 animate-spin" />{text.ru.loading}</main>;

  return (
    <main className={`min-h-screen overflow-x-auto bg-cover bg-center p-5 ${dark ? "bg-slate-950 text-slate-100" : "bg-slate-100 text-slate-900"}`} style={board.settings.background_url ? { backgroundImage: `url(${board.settings.background_url})` } : undefined}>
      <header className="mb-5 flex items-center gap-3">
        <span className="size-3 rounded-full" style={{ backgroundColor: board.project.color }} />
        <div>
          <p className={`text-xs ${dark ? "text-slate-400" : "text-slate-500"}`}>{t.publicBoard}</p>
          <h1 className="text-xl font-semibold">{board.project.name}</h1>
        </div>
      </header>
      <div className="flex items-start gap-4 pb-6">
        {board.columns.map((column) => {
          const columnTasks = board.tasks.filter((task) => task.column_id === column.id).sort((a, b) => a.position - b.position);
          return <section key={column.id} style={{ backgroundColor: softBackground(column.color), borderTopColor: column.color, borderTopWidth: 8 }} className={`flex max-h-[calc(100vh-7rem)] w-80 shrink-0 flex-col rounded-2xl border p-3 shadow-lg backdrop-blur-sm ${dark ? "border-white/20" : "border-white/50"}`}>
            <div className="mb-3 flex items-center justify-between px-1">
              <h2 className="font-semibold">{column.title}</h2>
              <span className={`rounded-full px-2 py-0.5 text-xs ${dark ? "bg-slate-800 text-slate-300" : "bg-white text-slate-500"}`}>{columnTasks.length}</span>
            </div>
            <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
              {columnTasks.map((task) => <article key={task.id} style={{ backgroundColor: dark ? "#1e293b" : task.color }} className={`shrink-0 overflow-hidden rounded-xl border shadow-sm ${dark ? "border-slate-700" : "border-slate-200"} ${task.completed_at ? "opacity-60 saturate-75" : ""}`}>
                {task.cover_url && <img src={task.cover_url} alt="" className="h-28 w-full object-cover" />}
                <div className="p-3">
                  <h3 className="text-sm font-medium leading-5">{task.title}</h3>
                  {task.description && <p className={`mt-2 line-clamp-2 text-xs leading-5 ${dark ? "text-slate-400" : "text-slate-500"}`}>{task.description}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {(task.sticker_ids ?? []).map((id) => stickers.has(id) ? <StickerChip key={id} sticker={stickers.get(id)!} /> : null)}
                    {task.due_date && <span className={`rounded-lg px-2 py-1 text-xs ${dark ? "bg-blue-950 text-blue-300" : "bg-blue-50 text-blue-800"}`}>{new Date(`${task.due_date}T00:00:00`).toLocaleDateString(language === "ru" ? "ru-RU" : "en-US")}</span>}
                  </div>
                  {(task.assignee_ids ?? []).length > 0 && <div className="mt-2 flex justify-end -space-x-1">
                    {(task.assignee_ids ?? []).slice(0, 5).map((id) => {
                      const profile = profiles.get(id);
                      const initials = (profile?.full_name ?? "?").split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
                      return <span key={id} title={profile?.full_name ?? ""} className={`grid size-6 place-items-center overflow-hidden rounded-full border text-[10px] font-semibold ${dark ? "border-slate-600 bg-slate-700 text-slate-100" : "border-white bg-blue-100 text-blue-700"}`}>{profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="size-full object-cover" /> : initials}</span>;
                    })}
                  </div>}
                </div>
              </article>)}
              {columnTasks.length === 0 && <p className={`rounded-xl border border-dashed p-4 text-center text-xs ${dark ? "border-slate-700 text-slate-500" : "border-slate-300 text-slate-400"}`}>0 {t.tasks}</p>}
            </div>
          </section>;
        })}
      </div>
    </main>
  );
}
