import { KM, MAX_REAL_BUDGET, WHEN, type Limits } from "@/lib/app/limits.ts";
import { call } from "./api.ts";
import { inviteHeaders } from "./invites.ts";
import { CALL_TIMEOUT_MS, type CallAsk, type Outcome, type Referral, type Said } from "./requests.ts";

type SearchAsk = Pick<CallAsk, "item" | "budget_inr" | "place" | "lang" | "consent">;
interface Position {
  lat?: number;
  lng?: number;
  approx?: boolean;
  unlocated?: boolean;
}
export function hasShopPosition(row: Position): row is Position & { lat: number; lng: number } {
  return !row.unlocated && Number.isFinite(row.lat) && Number.isFinite(row.lng);
}

interface ShopSource {
  source?: "osm" | "web";
  source_domain?: string | null;
}
export interface PreviewShop extends Position, ShopSource {
  id: string;
  name: string;
  source: "osm" | "web";
  road_km?: number | null;
}
export interface Preview {
  shops: PreviewShop[];
  web: "used" | "cached" | "off" | "cap" | "failed";
}
interface SearchShop extends Position, ShopSource {
  shop_id: string | null;
  shop: string;
  road_km: number | null;
  referred_from?: string | null;
}
export interface SearchCall extends SearchShop, Omit<Outcome, "line" | "lang" | "transcript"> {
  transcript: { speaker: "shop" | "agent"; text: string; text_en?: string | null }[];
  line_en?: string | null;
  request_id: string;
  status: "calling" | "connected" | "done" | "failed";
  line: string | null;
}
export type SearchQuestion = Referral & { kind: "referral" | "farther" | "choose"; shops?: PreviewShop[] };
export type SearchAnswer = Said & { shop_ids?: string[] };
export type Draft = Omit<SearchAsk, "consent">;

export interface RealSearch {
  own_phone?: boolean;
  id: string;
  status: "calling" | "asking" | "done" | "stopped";
  item: string;
  budget_inr: number | null;
  place: string;
  language: string;
  limit: number;
  reason: string | null;
  calls: SearchCall[];
  /** From backend-17 on: older statuses have no positions at all. */
  origin?: { lat: number; lng: number } | null;
  skipped: (SearchShop & { reason: string })[];
  deal: SearchCall | null;
  best_over: SearchCall | null;
  questions: SearchQuestion[];
}

type Context = Pick<SearchAsk, "place" | "lang">;

export function searchDraft(item: string, budget: string, context: Context) {
  if (!item.trim() || item.trim().length > 100) return null;
  const price = Number(budget);
  if (budget && (!Number.isInteger(price) || price < 1 || price > MAX_REAL_BUDGET)) return null;
  return {
    item: item.trim(), ...(price && { budget_inr: price }),
    place: context.place, ...(context.lang && { lang: context.lang }),
  };
}

export function searchBody(item: string, budget: string, consent: boolean, context: Context): SearchAsk | null {
  const draft = searchDraft(item, budget, context);
  return consent === true && draft ? { ...draft, consent } : null;
}

// Shop names, messages and speech can contain numbers even when contact fields are omitted.
export const publicText = (text: string) => text.replace(/\+?(?:\p{Nd}[ \t().-]*){8,}\p{Nd}/gu, "…");

const cleanSource = (row: ShopSource) => row.source_domain ? { source_domain: publicText(row.source_domain) } : {};
const cleanShop = (shop: PreviewShop) => ({ ...shop, name: publicText(shop.name), ...cleanSource(shop) });

function cleanSearch(search: RealSearch): RealSearch {
  const cleanCall = (row: SearchCall): SearchCall => ({
    ...row, ...cleanSource(row), shop: publicText(row.shop), line: row.line && publicText(row.line),
    ...(row.line_en && { line_en: publicText(row.line_en) }),
    transcript: (row.transcript ?? []).map(turn => ({ ...turn, text: publicText(turn.text),
      ...(turn.text_en && { text_en: publicText(turn.text_en) }) })),
  });
  return {
    ...search, item: publicText(search.item), place: publicText(search.place),
    // Every list may be missing from an older backend: the page reads empty ones, and nothing throws.
    calls: (search.calls ?? []).map(cleanCall), deal: search.deal ? cleanCall(search.deal) : null,
    best_over: search.best_over ? cleanCall(search.best_over) : null,
    skipped: (search.skipped ?? []).map(row => ({ ...row, ...cleanSource(row), shop: publicText(row.shop), reason: publicText(row.reason) })),
    questions: (search.questions ?? []).map(q => ({ ...q, message: publicText(q.message),
      ...(q.shops && { shops: q.shops.map(cleanShop) }),
      ...(q.message_en && { message_en: publicText(q.message_en) }),
      ...(q.heard && { heard: publicText(q.heard) }),
      ...(q.place && { place: { ...q.place, name: publicText(q.place.name) } }),
      ...(q.candidates && { candidates: q.candidates.map(c => ({ ...c, name: publicText(c.name) })) }),
    })),
  };
}

const path = (id: string) => `/api/real-search/${encodeURIComponent(id)}`;
export const previewShops = ({ item, place, lang }: Pick<SearchAsk, "item" | "place" | "lang">) =>
  call<Preview>("/api/real-search/shops", {
    method: "POST", headers: { ...inviteHeaders(), "content-type": "application/json" },
    body: JSON.stringify({ item, place, lang }),
  }, CALL_TIMEOUT_MS).then(({ web, shops }) => ({
    web, shops: shops.map(cleanShop),
  }));

const start = (endpoint: string, body: SearchAsk) =>
  call<{ id: string; status_url: string; token: string }>(endpoint, {
    method: "POST", headers: { ...inviteHeaders(), "content-type": "application/json" }, body: JSON.stringify(body),
  }, CALL_TIMEOUT_MS);

export const readRealSearch = (id: string, token: string) =>
  call<RealSearch>(path(id), { headers: { "X-Request-Token": token }, cache: "no-store" }, CALL_TIMEOUT_MS).then(cleanSearch);

export async function readTestRecording(id: string, token: string, signal: AbortSignal) {
  const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
  if (!base) throw new Error("Missing API URL");
  const response = await fetch(base + path(id) + "/recording", {
    headers: { "X-Request-Token": token }, cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(CALL_TIMEOUT_MS)]),
  });
  if (!response.ok || response.headers.get("content-type") !== "audio/wav") throw new Error("No recording");
  return response.blob();
}

export const answerRealSearch = (id: string, token: string, said: SearchAnswer) =>
  call<RealSearch>(path(id) + "/answer", {
    method: "POST", headers: { "X-Request-Token": token, "content-type": "application/json" }, body: JSON.stringify(said),
  }, CALL_TIMEOUT_MS).then(cleanSearch);

export const startRealSearch = (body: SearchAsk & { shop_ids: string[] }) => start("/api/real-search", body);
export const startSelf = (body: SearchAsk & { phone: string; own_number: true }) => start("/api/real-search/self", body);

const DRAFT = "reachable.realDraft";

// Only the fields needed to repeat the search. Never persist consent, credentials or a test number.
type DemoOptions = Pick<Limits, "km" | "by">;

export function saveDraft({ item, place: { label, lat, lng, state }, lang, budget_inr }: Draft, demo?: DemoOptions) {
  try {
    localStorage.setItem(DRAFT, JSON.stringify({ item: publicText(item), place: { label: publicText(label), lat, lng, state }, lang, budget_inr,
      ...(demo && { demo: { km: demo.km, by: demo.by } }) }));
  } catch { /* Storage is optional. */ }
}

export function readDraft(): (Draft & { demo?: DemoOptions }) | null {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
    const place = saved?.place;
    if (!place || typeof place.label !== "string" || !Number.isFinite(place.lat) || !Number.isFinite(place.lng)
      || typeof saved.item !== "string" || typeof saved.lang !== "string") return null;
    const draft = searchDraft(saved.item, String(saved.budget_inr ?? ""), saved);
    if (!draft || !KM.includes(saved.demo?.km) || !WHEN.includes(saved.demo?.by)) return draft;
    return { ...draft, demo: { km: saved.demo.km, by: saved.demo.by } };
  } catch { return null; }
}

export function resultDraft(search: RealSearch): Draft | null {
  if (!search.origin) return null;
  const { lat, lng } = search.origin;
  const saved = readDraft()?.place;
  const state = saved?.lat === lat && saved.lng === lng ? saved.state : undefined;
  return searchDraft(search.item, String(search.budget_inr ?? ""), {
    place: { label: search.place, lat, lng, ...(state && { state }) }, lang: search.language,
  });
}

export function repeatSearch(search: RealSearch) {
  const draft = resultDraft(search);
  if (!draft) return;
  const previous = readDraft();
  const same = previous?.item === draft.item && previous.place.lat === draft.place.lat && previous.place.lng === draft.place.lng;
  saveDraft(draft, same ? previous.demo : undefined);
}
