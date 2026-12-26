"use client";

/** The towns a search can start from, and the one this browser chose last. */
import type { Lang } from "@reachable/run";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { MAPPED, type TownId } from "@/lib/map/towns.ts";
import { fetchTowns } from "@/lib/live/api.ts";

export interface Town {
  id: TownId;
  /** In Latin script, as in the run's events. */
  name: string;
  /** The place in it where a search starts: itself, if it is small. */
  from: string;
  state: string;
  lat: number;
  lng: number;
  /** The town's own language. */
  lang: Lang;
}

/** What we know of the towns there is a map of. A search ends in a town's streets, so no other can be offered. */
export const KNOWN: Record<TownId, Town> = {
  pune: { id: "pune", name: "Pune", from: "Narhe", state: "Maharashtra", ...MAPPED.pune, lang: "mr-IN" },
  phaltan: { id: "phaltan", name: "Phaltan", from: "Phaltan", state: "Maharashtra", ...MAPPED.phaltan, lang: "mr-IN" },
  baramati: { id: "baramati", name: "Baramati", from: "Baramati", state: "Maharashtra", ...MAPPED.baramati, lang: "mr-IN" },
};
/** Until the backend's list is here, and without a backend. */
const DEFAULT = KNOWN.pune;

/** One of `GET /api/towns`. `languages`: the town's own first. */
interface Listed { id: TownId; name: string; state: string; center: { name?: string; lat: number; lng: number }; languages: Lang[] }

/** The usable ones of whatever the backend sent. Pure. */
export function readTowns(body: unknown): Town[] {
  const { towns } = (body ?? {}) as { towns?: unknown };
  if (!Array.isArray(towns)) return [];
  return (towns as Listed[]).filter((t) => Object.hasOwn(MAPPED, t?.id ?? "") && t.name && t.state && Number.isFinite(t.center?.lat) && Number.isFinite(t.center?.lng) && t.languages?.[0])
    .map(({ id, name, state, center, languages }) => ({ id, name, from: center.name ?? name, state, lat: center.lat, lng: center.lng, lang: languages[0]! }));
}

const KEY = "reachable.town";
const listeners = new Set<() => void>();
let chosen: string | null = null;
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};
function read(): string {
  if (chosen) return chosen;
  try {
    return localStorage.getItem(KEY) ?? DEFAULT.id;
  } catch {
    return DEFAULT.id;
  }
}

const ALONE: readonly Town[] = [DEFAULT];

export function useTowns() {
  const [towns, setTowns] = useState<readonly Town[]>(ALONE);
  const id = useSyncExternalStore(subscribe, read, () => DEFAULT.id);
  useEffect(() => {
    let gone = false;
    // Without a list, or without a backend, Pune is what there is.
    fetchTowns().then((body) => { const all = readTowns(body); if (!gone && all.length > 0) setTowns(all); }).catch(() => {});
    return () => { gone = true; };
  }, []);
  const choose = useCallback((next: Town) => {
    chosen = next.id;
    try { localStorage.setItem(KEY, next.id); } catch { /* The choice then lasts until the tab closes. */ }
    for (const f of listeners) f();
  }, []);
  return { towns, town: towns.find((t) => t.id === id) ?? towns[0]!, choose };
}
