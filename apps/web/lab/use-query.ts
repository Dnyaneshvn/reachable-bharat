"use client";

import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  addEventListener("popstate", f);
  return () => {
    listeners.delete(f);
    removeEventListener("popstate", f);
  };
};

/** The page is static HTML, so the query string is read in the browser, right after hydration. */
export function useQuery(): [URLSearchParams, (change: Record<string, string>) => void] {
  const search = useSyncExternalStore(subscribe, () => location.search, () => "");
  const set = useCallback((change: Record<string, string>) => {
    const next = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(change)) next.set(k, v);
    history.replaceState(null, "", `?${next}`);
    for (const f of listeners) f();
  }, []);
  return [new URLSearchParams(search), set];
}
