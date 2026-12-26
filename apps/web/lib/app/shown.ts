"use client";

import { useSyncExternalStore } from "react";

/** What a call's lines are shown in. */
export const SHOWN = ["original", "english", "both"] as const;
export type Shown = (typeof SHOWN)[number];

/** Translating costs about half of a live search, so there it is asked for. A recording has its English already. */
const FIRST = { live: "original", recorded: "both" } as const satisfies Record<string, Shown>;
export type Kind = keyof typeof FIRST;

const listeners = new Set<() => void>();
const chosen: Partial<Record<Kind, Shown>> = {};
const key = (kind: Kind) => `reachable.shown.${kind}`;

function read(kind: Kind): Shown {
  if (chosen[kind]) return chosen[kind];
  try {
    const saved = localStorage.getItem(key(kind));
    if (SHOWN.includes(saved as Shown)) return saved as Shown;
  } catch {
    // Storage can be blocked. The choice then lasts until the tab closes.
  }
  return FIRST[kind];
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};

/** Remembered separately for live searches and recorded ones. */
export function useShown(kind: Kind) {
  const as = useSyncExternalStore(subscribe, () => read(kind), () => FIRST[kind]);
  const choose = (next: Shown) => {
    chosen[kind] = next;
    try { localStorage.setItem(key(kind), next); } catch { /* see above */ }
    for (const f of listeners) f();
  };
  return { as, choose };
}
export type ShownChoice = ReturnType<typeof useShown>;
