"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { isUiLang, type UiLang } from "./index.ts";

const KEY = "reachable.lang";
const listeners = new Set<() => void>();
let chosen: UiLang | null = null;

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};

function read(): UiLang {
  if (chosen) return chosen;
  const asked = new URLSearchParams(location.search).get("lang");
  if (isUiLang(asked)) return asked;
  try {
    const saved = localStorage.getItem(KEY);
    if (isUiLang(saved)) return saved;
  } catch {
    // Storage can be blocked. The choice then lasts until the tab closes.
  }
  return "en";
}

/** The interface language: a click, then `?lang=`, then last time's choice, then English, whatever the browser says. */
export function useLang(): [UiLang, (lang: UiLang) => void] {
  const lang = useSyncExternalStore(subscribe, read, () => "en" as const);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const set = useCallback((next: UiLang) => {
    chosen = next;
    try { localStorage.setItem(KEY, next); } catch { /* see above */ }
    for (const f of listeners) f();
  }, []);
  return [lang, set];
}
