"use client";

import { useSyncExternalStore } from "react";

/** Which sidebar groups this person opened or closed; kept in the browser, shared by both menus. */
type Saved = Record<string, boolean>;

const KEY = "agrilink:nav-groups";
const NONE: Saved = {};
const listeners = new Set<() => void>();
let saved: Saved | null = null;

function read(): Saved {
  if (saved) return saved;
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    saved = v && typeof v === "object" ? (v as Saved) : NONE;
  } catch {
    saved = NONE;
  }
  return saved;
}

function write(next: Saved) {
  saved = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage is blocked: remembered until the page is closed */
  }
  listeners.forEach((l) => l());
}

export function setGroupOpen(key: string, open: boolean) {
  write({ ...read(), [key]: open });
}

/** Someone goes to a page in a group they closed: show it again. */
export function reopenGroup(key: string) {
  if (read()[key] !== false) return;
  const next = { ...read() };
  delete next[key];
  write(next);
}

export function useSavedGroups(): Saved {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => NONE,
  );
}
