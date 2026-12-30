"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckSquare, LogOut } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import type { Profile } from "@/lib/types";
import { initials } from "@/lib/utils";

export function AppHeader({ user }: { user: Profile | null }) {
  const router = useRouter();
  const displayName = user?.full_name || user?.email || "Пользователь";

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="flex h-16 items-center justify-between px-4 md:px-6">
        <Link href="/dashboard" className="flex items-center gap-2 font-bold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-950 text-white"><CheckSquare className="h-5 w-5" /></span>
          <span className="hidden sm:inline">Avantage CRM</span>
        </Link>
        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-medium">{displayName}</p>
            <p className="text-xs text-slate-500">{user?.email}</p>
          </div>
          <Avatar>
            {user?.id && <AvatarImage src={`/api/users/${user.id}/avatar`} alt="" />}
            <AvatarFallback>{initials(displayName, user?.email)}</AvatarFallback>
          </Avatar>
          <Button variant="ghost" size="icon" onClick={signOut} title="Выйти">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </header>
  );
}
