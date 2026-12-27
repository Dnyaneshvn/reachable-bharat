"use client";

/** This browser's searches. They are kept here and nowhere else (prompts/frontend-06.md, 5). */
import type { EndReason, RunEvent } from "@reachable/run";
import { useSyncExternalStore } from "react";
import type { UiLang } from "@/lib/i18n/index.ts";
import type { Limits } from "./limits.ts";

export interface Kept {
  /** The run, or the recording that was watched. */
  id: string;
  /** When it was started here, in ms. */
  at: number;
  text: string;
  limits: Limits;
  /** The language the shops were called in, two letters. */
  speaks: string;
  item: string;
  item_en?: string | undefined;
  /** Where it started, as the list shows it: "Narhe, Pune". */
  place?: string | undefined;
  /** The shops it called, by name, so that the list can be searched for them. */
  shops?: readonly string[] | undefined;
  outcome: EndReason | "open";
  /** Set if it was a recorded search: its events are on the site. */
  recording?: string | undefined;
  /** A live run is gone from the server after a day, so what happened is kept with it. */
  events?: RunEvent[] | undefined;
  taken?: readonly string[] | undefined;
}

const KEY = "reachable.searches";
export const MOST = 50;
const NONE: readonly Kept[] = [];
const listeners = new Set<() => void>();
let cache: readonly Kept[] | null = null;

/** The newest first, each once, and no more than fit. */
export const put = (all: readonly Kept[], one: Kept): Kept[] => [one, ...all.filter((k) => k.id !== one.id)].slice(0, MOST);

function read(): readonly Kept[] {
  if (cache) return cache;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(saved) ? saved.filter((k): k is Kept => typeof k?.id === "string" && typeof k.item === "string") : NONE;
  } catch {
    cache = NONE;
  }
  return cache;
}

function write(next: readonly Kept[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Blocked, or full. The list then lasts until the tab closes.
  }
  for (const f of listeners) f();
}

export const keep = (one: Kept) => write(put(read(), one));
export const forget = () => write(NONE);

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};
export const useSearches = () => useSyncExternalStore(subscribe, read, () => NONE);

/** How the list says it ended. Saying no to going farther stopped it too. */
export type Outcome = "found" | "none" | "stopped" | "open";
export const outcomeOf = (k: Pick<Kept, "outcome">): Outcome =>
  k.outcome === "found" ? "found" : k.outcome === "exhausted" ? "none" : k.outcome === "open" ? "open" : "stopped";

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** The ones whose item, place or a shop's name has every word typed, in any order. */
export function findKept(all: readonly Kept[], typed: string): readonly Kept[] {
  const words = fold(typed).split(/\s+/).filter(Boolean);
  if (words.length === 0) return all;
  return all.filter((k) => {
    const hay = fold([k.item, k.item_en, k.text, k.place, ...(k.shops ?? [])].filter(Boolean).join(" "));
    return words.every((w) => hay.includes(w));
  });
}

/** Started since this morning, and before. `now` in ms; days end at midnight where the browser is. */
export function groupKept(all: readonly Kept[], now: number): { today: Kept[]; earlier: Kept[] } {
  const morning = new Date(now);
  morning.setHours(0, 0, 0, 0);
  return { today: all.filter((k) => k.at >= morning.getTime()), earlier: all.filter((k) => k.at < morning.getTime()) };
}

/** Delete my history: one question, then gone. Saying yes without having been asked deletes nothing. */
export type Forgetting = "idle" | "asking" | "done";
export function forgetting(now: Forgetting, act: "ask" | "yes" | "no"): { now: Forgetting; wipe: boolean } {
  if (act === "ask") return { now: "asking", wipe: false };
  if (now !== "asking") return { now, wipe: false };
  return act === "yes" ? { now: "done", wipe: true } : { now: "idle", wipe: false };
}
