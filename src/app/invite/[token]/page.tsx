"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CheckSquare, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Profile } from "@/lib/types";

type InviteDetails = {
  email: string;
  expires_at: string;
  accepted: boolean;
  project: { id: string; name: string };
  invited_by: string;
};

export default function InvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params.token;
  const [invite, setInvite] = useState<InviteDetails | null>(null);
  const [user, setUser] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [inviteResponse, authResponse] = await Promise.all([
          fetch(`/api/invites/${token}`, { cache: "no-store" }),
          fetch("/api/auth/me", { cache: "no-store" }),
        ]);
        const inviteData = await inviteResponse.json().catch(() => ({}));
        if (!active) return;
        if (!inviteResponse.ok) {
          setError(inviteData.error ?? "Приглашение не найдено");
          return;
        }
        setInvite(inviteData.invitation);
        if (authResponse.ok) {
          const authData = await authResponse.json().catch(() => ({}));
          if (active) setUser(authData.user ?? null);
        }
      } catch {
        if (active) setError("Сервер недоступен. Попробуйте позже.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  async function acceptInvite() {
    setAccepting(true);
    setError(null);
    try {
      const response = await fetch(`/api/invites/${token}`, { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "Не удалось принять приглашение");
        return;
      }
      router.replace(`/projects/${data.project.id}`);
      router.refresh();
    } catch {
      setError("Сервер недоступен. Попробуйте позже.");
    } finally {
      setAccepting(false);
    }
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.reload();
  }

  const next = encodeURIComponent(`/invite/${token}`);
  const emailMatches = Boolean(user && invite && (user.email ?? "").toLowerCase() === invite.email.toLowerCase());

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <Card className="w-full max-w-lg">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-950 text-white"><CheckSquare className="h-6 w-6" /></div>
          <CardTitle className="text-2xl">Приглашение в проект</CardTitle>
          <CardDescription>Avantage CRM</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-8 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Загружаем приглашение...</div>
          ) : invite ? (
            <>
              <div className="rounded-xl bg-slate-50 p-4 text-center">
                <p className="text-sm text-slate-500">{invite.invited_by} приглашает</p>
                <p className="mt-1 text-xl font-semibold">{invite.project.name}</p>
                <p className="mt-2 text-sm text-slate-600">для email: {invite.email}</p>
              </div>
              {invite.accepted ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Это приглашение уже использовано.</p>
              ) : !user ? (
                <div className="space-y-3">
                  <p className="text-sm text-slate-600">Войдите или зарегистрируйтесь с email <b>{invite.email}</b>, затем вы автоматически вернётесь к этому приглашению.</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Button asChild><Link href={`/signup?next=${next}`}>Зарегистрироваться</Link></Button>
                    <Button asChild variant="outline"><Link href={`/login?next=${next}`}>Войти</Link></Button>
                  </div>
                </div>
              ) : emailMatches ? (
                <Button className="w-full" onClick={acceptInvite} disabled={accepting}>
                  {accepting && <Loader2 className="h-4 w-4 animate-spin" />} Принять приглашение
                </Button>
              ) : (
                <div className="space-y-3">
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Вы вошли как {user.email ?? "текущий пользователь"}. Для этого приглашения нужен email {invite.email}.</p>
                  <Button className="w-full" variant="outline" onClick={signOut}>Выйти и войти под нужным email</Button>
                </div>
              )}
            </>
          ) : null}
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        </CardContent>
      </Card>
    </main>
  );
}
