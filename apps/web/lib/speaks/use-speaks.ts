"use client";

import { useCallback, useSyncExternalStore } from "react";
import { isSpeaks, type Speaks } from "./index.ts";

const listeners = new Set<() => void>();
/** Kept from page to page, and not over a refresh: the greetings then ring again. */
let chosen: Speaks | null = null;

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};

function read(): Speaks | null {
  if (chosen) return chosen;
  const asked = new URLSearchParams(location.search).get("speaks");
  return isSpeaks(asked) ? asked : null;
}

/** The language the reader picked for the shopkeeper, or null: they haven't been asked, or didn't answer. */
export function useSpeaks(): [Speaks | null, (to: Speaks) => void] {
  const speaks = useSyncExternalStore(subscribe, read, () => null);
  const set = useCallback((to: Speaks) => {
    chosen = to;
    for (const f of listeners) f();
  }, []);
  return [speaks, set];
}
