/** The few backend calls the browser makes. Shapes are in docs/API.md. */
import type { Lang, Place, RunEvent } from "@reachable/run";

/** The longest `item` that `POST /api/try` takes. */
export const MAX_ITEM = 100;

const TIMEOUT_MS = 10_000;
/** The plan is written by a model before the answer comes. */
const PLAN_TIMEOUT_MS = 30_000;

export interface LiveRoom { room: string; url: string; token: string; expires_at: string }

export interface TryCall {
  run_id: string;
  live: LiveRoom;
  max_duration_s: number;
}

export interface SearchRequest {
  text: string;
  /** What the summary and the questions are written in. */
  buyer_lang: Lang;
  /** What the shops are greeted in. */
  call_lang: Lang;
  origin: Place;
  radius_km: number;
  max_price_inr?: number;
  needed_by?: "today" | "week";
}

/**
 * `offline`: no backend, or it can't take calls. `busy`: too many from this address. `cap`: everyone's searches for today
 * are used up. `detail`: it needs one more answer, in `question`.
 */
export class ApiProblem extends Error {
  constructor(readonly kind: "offline" | "busy" | "cap" | "detail", readonly retryAfterS = 0, readonly question = "") {
    super(kind);
  }
}

async function call<T>(path: string, init?: RequestInit, timeout = TIMEOUT_MS): Promise<T> {
  const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
  if (!base) throw new ApiProblem("offline");
  let response: Response;
  try {
    response = await fetch(base + path, { ...init, signal: AbortSignal.timeout(timeout) });
  } catch {
    throw new ApiProblem("offline");
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok && body) return body as T;
  const { error } = (body ?? {}) as { error?: { code?: string; retry_after_s?: number; question?: string } };
  const kind = error?.code === "rate_limited" ? "busy" : error?.code === "daily_cap" ? "cap" : error?.code === "needs_detail" && error.question ? "detail" : "offline";
  throw new ApiProblem(kind, error?.retry_after_s, error?.question);
}

const post = <T>(path: string, body: object = {}, timeout?: number) =>
  call<T>(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, timeout);

export const startTry = (body: { lang: string; item?: string }) => post<TryCall>("/api/try", body);

export const runEvents = async (runId: string, after = 0) =>
  (await call<{ events: RunEvent[] }>(`/api/runs/${encodeURIComponent(runId)}/events?after=${after}`)).events;

const search = (runId: string, what: string) => `/api/search/${encodeURIComponent(runId)}/${what}`;
/** Plans a search: the brief and the shops arrive as events. No shop is called before `beginCalls`. */
export const planSearch = (body: SearchRequest) => post<{ run_id: string; live?: LiveRoom | null }>("/api/search", body, PLAN_TIMEOUT_MS);
export const beginCalls = (runId: string) => post(search(runId, "start"));
export const answerProposal = (runId: string, proposal_id: string, accepted: boolean) => post(search(runId, "answer"), { proposal_id, accepted });
/** This shop's call comes to the visitor. The new token may publish a microphone. */
export const takeCall = (runId: string, lead_id: string) => post<{ live?: LiveRoom | null }>(search(runId, "take"), { lead_id });
export const stopSearch = (runId: string) => post(search(runId, "stop"));
