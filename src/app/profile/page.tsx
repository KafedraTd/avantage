"use client";

import { AppShell } from "@/components/layout/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useRequireAuth } from "@/lib/use-auth";
import { initials } from "@/lib/utils";

export default function ProfilePage() {
  const { user, loading } = useRequireAuth();
  if (loading) return <LoadingScreen label="Проверяем авторизацию..." />;
  const name = user?.full_name || user?.email || "Пользователь";
  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl px-4 py-8 md:px-6">
        <h1 className="text-3xl font-bold tracking-tight">Мой профиль</h1>
        <Card className="mt-6">
          <CardHeader><CardTitle>Основная информация</CardTitle></CardHeader>
          <CardContent className="flex items-center gap-4">
            <Avatar className="h-16 w-16 bg-amber-500 text-xl text-slate-950"><AvatarFallback>{initials(name, user?.email)}</AvatarFallback></Avatar>
            <div>
              <p className="text-lg font-semibold">{name}</p>
              <p className="text-sm text-slate-500">{user?.email}</p>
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
