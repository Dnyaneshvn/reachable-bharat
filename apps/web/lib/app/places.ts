/** Any place in India, and what is known round it (docs/API.md, "Anywhere"). Pure, apart from `round`'s callers. */
import type { Lang } from "@reachable/run";
import type { TownData } from "@/lib/map/load.ts";

export interface Place {
  id: string;
  name: string;
  /** The city or town it is part of. */
  area: string | null;
  district: string | null;
  state: string;
  lat: number;
  lng: number;
  language: { lang: Lang; state: string; fallback: boolean; state_lang?: string | undefined };
}

export interface DemoShop {
  id: string;
  name: string;
  name_local?: string | undefined;
  kind: string;
  place: { name: string; lat: number; lng: number };
  road_km: number;
}

export interface RealShop {
  id: string;
  name: string;
  name_local?: string | undefined;
  kind: string;
  lat: number;
  lng: number;
  road_km: number;
}

export interface Area {
  id: string;
  place: Place;
  center: { name: string; lat: number; lng: number };
  radius_km: number;
  /** Null when OpenStreetMap couldn't be reached: the demo still works, on a map without streets. */
  map: (TownData & { origin: { lat: number; lng: number } }) | null;
  demo: DemoShop[];
  /** Null when OpenStreetMap's shops couldn't be fetched. */
  real: RealShop[] | null;
}

/** About 100 m: no point closer than that is ever sent. */
export const round = (v: number) => Math.round(v * 1000) / 1000;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const orNull = (v: unknown) => (isText(v) ? v : null);
const LANG = /^[a-z]{2}-IN$/;

export function readPlace(v: unknown): Place | null {
  if (!isObject(v) || !isText(v.id) || !isText(v.name) || !isText(v.state) || !isNumber(v.lat) || !isNumber(v.lng)) return null;
  const language = isObject(v.language) ? v.language : {};
  // Without a language the calls would have none: Hindi, said to be so, as the backend does for a state it doesn't know.
  const lang = typeof language.lang === "string" && LANG.test(language.lang) ? (language.lang as Lang) : null;
  return {
    id: v.id, name: v.name, area: orNull(v.area), district: orNull(v.district), state: v.state, lat: v.lat, lng: v.lng,
    language: { lang: lang ?? "hi-IN", state: isText(language.state) ? language.state : v.state, fallback: !lang || language.fallback === true, state_lang: orNull(language.state_lang) ?? undefined },
  };
}

/** `GET /api/places`: the usable ones, in its order. */
export function readPlaces(body: unknown): Place[] {
  const places = isObject(body) && Array.isArray(body.places) ? body.places : [];
  return places.map(readPlace).filter((p): p is Place => p !== null);
}

const rows = (v: unknown) => (Array.isArray(v) ? v.filter((r): r is number[] => Array.isArray(r) && r.every(isNumber)) : []);

function readMap(v: unknown): Area["map"] {
  if (!isObject(v) || v.status !== "ok" || !isObject(v.origin) || !isNumber(v.origin.lat) || !isNumber(v.origin.lng) || !isNumber(v.unit)) return null;
  return { origin: { lat: v.origin.lat, lng: v.origin.lng }, unit: v.unit, roads: rows(v.roads), water: rows(v.water), buildings: rows(v.buildings) };
}

function readDemo(v: unknown): DemoShop | null {
  if (!isObject(v) || !isText(v.id) || !isText(v.name) || !isObject(v.place) || !isNumber(v.place.lat) || !isNumber(v.place.lng) || !isNumber(v.road_km)) return null;
  // Only the invented ones. Anything not marked so is left out rather than shown as a demo shop.
  if (v.simulated !== true) return null;
  return { id: v.id, name: v.name, name_local: orNull(v.name_local) ?? undefined, kind: isText(v.kind) ? v.kind : "general", place: { name: isText(v.place.name) ? v.place.name : "", lat: v.place.lat, lng: v.place.lng }, road_km: v.road_km };
}

/** Name, kind, place and distance, and nothing else, whatever else came. */
function readReal(v: unknown): RealShop | null {
  if (!isObject(v) || !isText(v.id) || !isText(v.name) || !isNumber(v.lat) || !isNumber(v.lng) || !isNumber(v.road_km)) return null;
  return { id: v.id, name: v.name, name_local: orNull(v.name_local) ?? undefined, kind: isText(v.kind) ? v.kind : "general", lat: v.lat, lng: v.lng, road_km: v.road_km };
}

/** `GET /api/area`. Null if it isn't one. */
export function readArea(body: unknown): Area | null {
  if (!isObject(body) || !isText(body.id)) return null;
  const place = readPlace(body.place);
  const center = isObject(body.center) && isNumber(body.center.lat) && isNumber(body.center.lng) ? body.center : null;
  if (!place || !center) return null;
  const demo = isObject(body.demo) && Array.isArray(body.demo.shops) ? body.demo.shops.map(readDemo).filter((s): s is DemoShop => s !== null) : [];
  const real = isObject(body.real) && body.real.status === "ok" && Array.isArray(body.real.shops) ? body.real.shops.map(readReal).filter((s): s is RealShop => s !== null) : null;
  return {
    id: body.id, place,
    center: { name: isText(center.name) ? center.name : place.name, lat: center.lat as number, lng: center.lng as number },
    radius_km: isNumber(body.radius_km) ? body.radius_km : 5,
    map: readMap(body.map), demo, real: real && real.toSorted((a, b) => a.road_km - b.road_km),
  };
}

/** Where it is, as a line under its name: the town and the state, without saying the same twice. */
export const placeLine = (p: Place) => [...new Set([p.area, p.district, p.state].filter((s): s is string => Boolean(s) && s !== p.name))].join(", ");
