"use client";

import { useSyncExternalStore } from "react";

let onlineSet = new Set<string>();
let listeners: (() => void)[] = [];
let started = false;

function emit() {
  for (const listener of listeners) listener();
}

async function poll() {
  try {
    const res = await fetch("/api/presence", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json() as { online?: string[] };
      const next = new Set(data.online ?? []);
      const changed = next.size !== onlineSet.size || [...next].some((id) => !onlineSet.has(id));
      if (changed) {
        onlineSet = next;
        emit();
      }
    }
  } catch {
    // network hiccup — keep previous state
  }
}

function ensureStarted() {
  if (started || typeof window === "undefined") return;
  started = true;
  void poll();
  window.setInterval(() => void poll(), 30_000);
}

function subscribe(listener: () => void) {
  listeners.push(listener);
  ensureStarted();
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

export function useOnlineUsers(): Set<string> {
  return useSyncExternalStore(subscribe, () => onlineSet, () => onlineSet);
}
