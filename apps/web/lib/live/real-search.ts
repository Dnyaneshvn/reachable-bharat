import { call } from "./api.ts";
import { inviteHeaders } from "./invites.ts";
import { CALL_TIMEOUT_MS, type CallAsk, type Outcome, type Referral, type Said } from "./requests.ts";

type SearchAsk = Pick<CallAsk, "item" | "budget_inr" | "place" | "lang" | "consent">;
export interface SearchCall extends Omit<Outcome, "line" | "lang"> {
  request_id: string;
  shop: string;
  road_km: number | null;
  status: "calling" | "done" | "failed";
  line: string | null;
}
export interface RealSearch {
  id: string;
  status: "calling" | "asking" | "done" | "stopped";
  item: string;
  budget_inr: number | null;
  place: string;
  language: string;
  limit: number;
  reason: string | null;
  calls: SearchCall[];
  skipped: { shop: string; road_km: number | null; reason: string }[];
  deal: SearchCall | null;
  best_over: SearchCall | null;
  questions: (Referral & { kind: "referral" | "farther" })[];
}

export function searchBody(item: string, budget: string, consent: boolean, context: Pick<SearchAsk, "place" | "lang">): SearchAsk | null {
  if (consent !== true || !item.trim() || item.trim().length > 100) return null;
  const price = Number(budget);
  if (budget && (!Number.isInteger(price) || price < 1 || price > 10_000_000)) return null;
  return {
    item: item.trim(), ...(price && { budget_inr: price }), consent,
    place: context.place, ...(context.lang && { lang: context.lang }),
  };
}

const path = (id: string) => `/api/real-search/${encodeURIComponent(id)}`;
export const startRealSearch = (body: SearchAsk) =>
  call<{ id: string; status_url: string; token: string }>("/api/real-search", {
    method: "POST", headers: { ...inviteHeaders(), "content-type": "application/json" }, body: JSON.stringify(body),
  }, CALL_TIMEOUT_MS);

export const readRealSearch = (id: string, token: string) =>
  call<RealSearch>(path(id), { headers: { "X-Request-Token": token }, cache: "no-store" }, CALL_TIMEOUT_MS);

export const answerRealSearch = (id: string, token: string, said: Said) =>
  call<RealSearch>(path(id) + "/answer", {
    method: "POST", headers: { "X-Request-Token": token, "content-type": "application/json" }, body: JSON.stringify(said),
  }, CALL_TIMEOUT_MS);
