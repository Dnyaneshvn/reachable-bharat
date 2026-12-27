"use client";

import { useSyncExternalStore } from "react";

/** Whether the visitor folded the panel to its strip. Remembered in this browser. */
const KEY = "reachable.panel";
const listeners = new Set<() => void>();
let chosen: boolean | null = null;

/** Folded, as last chosen here. */
export function read(): boolean {
  if (chosen !== null) return chosen;
  try {
    return localStorage.getItem(KEY) === "folded";
  } catch {
    return false;
  }
}

export function setFolded(folded: boolean) {
  chosen = folded;
  try { localStorage.setItem(KEY, folded ? "folded" : "open"); } catch { /* blocked: it lasts until the tab closes */ }
  for (const f of listeners) f();
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};
export const useFolded = () => useSyncExternalStore(subscribe, read, () => false);
