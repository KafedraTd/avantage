"use client";

import { AppShell } from "@/components/layout/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useRequireAuth } from "@/lib/use-auth";
import { useState } from "react";
import { initials } from "@/lib/utils";

export default function ProfilePage() {
  const { user, loading } = useRequireAuth();
  const [avatarVersion, setAvatarVersion] = useState(0);
  if (loading) return <LoadingScreen label="Проверяем авторизацию..." />;
  const name = user?.full_name || user?.email || "Пользователь";
  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl px-4 py-8 md:px-6">
        <h1 className="text-3xl font-bold tracking-tight">Мой профиль</h1>
        <Card className="mt-6">
          <CardHeader><CardTitle>Основная информация</CardTitle></CardHeader>
          <CardContent className="flex items-center gap-4">
            <label
              className="relative inline-flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-amber-500 text-xl font-medium text-slate-950"
              title="Загрузить или заменить аватар"
            >
              {user?.id && <img src={`/api/users/${user.id}/avatar?v=${avatarVersion}`} alt="" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
              <span className="relative">{initials(name, user?.email)}</span>
              <input
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                type="file"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file || !user?.id) return;
                  const fd = new FormData();
                  fd.append("file", file);
                  const res = await fetch("/api/users/avatar", { method: "POST", body: fd });
                  if (res.ok) setAvatarVersion(Date.now());
                  else alert((await res.json().catch(() => null))?.error ?? "Не удалось загрузить аватар");
                }}
              />
            </label>
            <div>
              <p className="text-lg font-semibold">{name}</p>
              <p className="text-sm text-slate-500">{user?.email}</p>
              <p className="mt-1 text-xs text-slate-400">Нажмите на круг, чтобы загрузить аватар — он будет виден всем, если в разделе «Кадры» для вас не загружено служебное фото.</p>
            </div>
          </CardContent>
        </Card>
        <Card className="mt-4 border-dashed">
          <CardContent className="p-5 text-sm text-slate-600">Редактирование профиля, уведомления, статус и смена пароля будут добавлены следующим этапом — как в YouGile.</CardContent>
        </Card>
      </main>
    </AppShell>
  );
}
