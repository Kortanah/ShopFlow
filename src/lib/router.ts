"use client";

import { useSyncExternalStore } from "react";

/** Navigate the SPA via hash routes (works inside sandbox preview iframes). */
export function navigate(to: string) {
  if (to.startsWith("#")) to = to.slice(1);
  if (!to.startsWith("/")) to = "/" + to;
  if (window.location.hash.slice(1) === to) return;
  window.location.hash = to;
}

const listeners = new Set<() => void>();
let currentPath = typeof window !== "undefined" ? normalize(window.location.hash) : "/";

function normalize(hash: string) {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  const path = raw && raw.startsWith("/") ? raw : "/" + (raw ?? "");
  return path.replace(/\/+$/, "") || "/";
}

if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => {
    currentPath = normalize(window.location.hash);
    listeners.forEach((l) => l());
    window.scrollTo({ top: 0 });
  });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function getSnapshot() {
  return currentPath;
}

/** Reactive hash route, e.g. "/app/inbox". */
export function useHashRoute(): string {
  const path = useSyncExternalStore(subscribe, getSnapshot, () => "/");
  return path;
}
