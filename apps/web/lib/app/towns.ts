"use client";

/** The towns a search can start from, and the one this browser chose last. */
import type { Lang } from "@reachable/run";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { MAPPED, type TownId } from "@/lib/map/towns.ts";
import { fetchTowns } from "@/lib/live/api.ts";
import { readPlace, type Place } from "./places.ts";

export interface Town {
  /** A town's, or a chosen place's from `/api/places`. */
  id: TownId | (string & {});
  /** In Latin script, as in the run's events. */
  name: string;
  /** The place in it where a search starts: itself, if it is small. */
  from: string;
  state: string;
  lat: number;
  lng: number;
  /** The town's own language. */
  lang: Lang;
  /** Chosen anywhere in India, not one of the towns. Its map and shops come from `/api/area`. */
  place?: Place | undefined;
}

/** A place as somewhere to search from. */
export const fromPlace = (place: Place): Town => ({ id: place.id, name: place.area ?? place.name, from: place.name, state: place.state, lat: place.lat, lng: place.lng, lang: place.language.lang, place });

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
/** The place itself, when it isn't a town: nothing else would bring it back. */
const PLACE_KEY = "reachable.place";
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

/** Whether the place is one this browser chose, not only the default it was given. */
function readMine(): boolean {
  if (chosen) return true;
  try { return localStorage.getItem(KEY) !== null; } catch { return false; }
}

let picked: { raw: string | null; town: Town | null } = { raw: null, town: null };
function readPicked(): Town | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(PLACE_KEY); } catch { return picked.town; /* Blocked: the choice lasts until the tab closes. */ }
  if (raw !== picked.raw) {
    let place: Place | null = null;
    try { place = readPlace(JSON.parse(raw ?? "null")); } catch { /* not ours */ }
    picked = { raw, town: place && fromPlace(place) };
  }
  return picked.town;
}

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
    if (next.place) picked = { raw: JSON.stringify(next.place), town: next };
    try {
      localStorage.setItem(KEY, next.id);
      if (next.place) localStorage.setItem(PLACE_KEY, picked.raw!);
    } catch { /* The choice then lasts until the tab closes. */ }
    for (const f of listeners) f();
  }, []);
  const place = useSyncExternalStore(subscribe, readPicked, () => null);
  const town = towns.find((t) => t.id === id) ?? (place?.id === id ? place : null) ?? (Object.hasOwn(KNOWN, id) ? KNOWN[id as TownId] : towns[0]!);
  const mine = useSyncExternalStore(subscribe, readMine, () => false);
  return { towns, town, choose, mine };
}
