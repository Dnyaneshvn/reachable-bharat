/** The few backend calls the browser makes. Shapes are in docs/API.md. */
import type { Lang, NeededBy, RunEvent } from "@reachable/run";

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
  /** An id from `/api/towns`. Without it, and without `place`, the backend asks no questions. */
  town?: string;
  /** A place from `/api/places`, rounded; instead of `town`. */
  place?: { lat: number; lng: number };
  radius_km: number;
  max_price_inr?: number;
  needed_by?: NeededBy;
  /** How the buyer made the request. */
  source?: Source;
}
export type Source = "text" | "voice" | "photo";

/** Whether this site has a backend at all. Without one there is nothing to speak to, or to show a photo. */
export const HAS_API = Boolean(process.env.NEXT_PUBLIC_API_URL);

/**
 * `offline`: no backend, or it can't take calls. `busy`: too many from this address. `cap`: everyone's searches for today
 * are used up. `detail`: it needs one more answer, in `question`.
 */
export class ApiProblem extends Error {
  constructor(readonly kind: "offline" | "busy" | "cap" | "detail", readonly retryAfterS = 0, readonly question = "", readonly code = "", readonly said = "") {
    super(kind);
  }
}

export async function call<T>(path: string, init: RequestInit = {}, timeout = TIMEOUT_MS): Promise<T> {
  const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
  if (!base) throw new ApiProblem("offline");
  let response: Response;
  try {
    response = await fetch(base + path, { ...init, signal: AbortSignal.any([AbortSignal.timeout(timeout), ...(init.signal ? [init.signal] : [])]) });
  } catch {
    throw new ApiProblem("offline");
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok && body) return body as T;
  const { error } = (body ?? {}) as { error?: { code?: string; retry_after_s?: number; question?: string; message?: string } };
  const kind = error?.code === "rate_limited" ? "busy" : error?.code === "daily_cap" ? "cap" : error?.code === "needs_detail" && error.question ? "detail" : "offline";
  // `said`: the backend's own sentence, for the pages that show it as it is.
  throw new ApiProblem(kind, error?.retry_after_s, error?.question, error?.code, typeof error?.message === "string" ? error.message : "");
}

export const post = <T>(path: string, body: object = {}, timeout?: number) =>
  call<T>(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, timeout);

/** Sarvam reads it while the visitor waits, and phones upload slowly. */
const READ_TIMEOUT_MS = 30_000;
const send = <T>(path: string, file: Blob, signal: AbortSignal) => call<T>(path, { method: "POST", headers: { "content-type": file.type }, body: file, signal }, READ_TIMEOUT_MS);

/** The request, spoken. The recording is sent once and kept nowhere. */
export const dictate = (recording: Blob, signal: AbortSignal) => send<{ text: string; lang: Lang | null }>("/api/dictate", recording, signal);

export interface WhichOne { text: string; text_en: string; options: { id: string; label: string }[] }
/** The item on a photo of a label or a list. With several on it there is a `question` and no `text`. */
export const readPhoto = (photo: Blob, lang: string, signal: AbortSignal) => send<{ text: string | null; read: string; question: WhichOne | null }>(`/api/photo?buyer_lang=${lang}-IN`, photo, signal);

export const startTry = (body: { lang: string; item?: string }) => post<TryCall>("/api/try", body);

export const runEvents = async (runId: string, after = 0) =>
  (await call<{ events: RunEvent[] }>(`/api/runs/${encodeURIComponent(runId)}/events?after=${after}`)).events;

const search = (runId: string, what: string) => `/api/search/${encodeURIComponent(runId)}/${what}`;
/** Plans a search: the brief and the shops arrive as events. No shop is called before `beginCalls`. */
export const planSearch = (body: SearchRequest) => post<{ run_id: string; live?: LiveRoom | null }>("/api/search", body, PLAN_TIMEOUT_MS);
export const fetchTowns = () => call<unknown>("/api/towns");
/** Places in India for the search box. `signal` drops an older one. */
export const findPlaces = (q: string, signal: AbortSignal) => call<unknown>(`/api/places?q=${encodeURIComponent(q)}`, { signal });
/** The named place nearest to a point the buyer gave, already rounded. */
export const placeAt = (lat: number, lng: number) => call<unknown>(`/api/places/reverse?lat=${lat}&lng=${lng}`);
/** The first time anybody asks for a point, its shops are written: up to about 30 s. */
const AREA_TIMEOUT_MS = 45_000;
export const fetchArea = (lat: number, lng: number, signal?: AbortSignal) => call<unknown>(`/api/area?lat=${lat}&lng=${lng}`, signal ? { signal } : {}, AREA_TIMEOUT_MS);
/** One question answered: with one of its options, or in the buyer's own words. */
export const replyTo = (runId: string, question_id: string, answer: { option_id: string } | { text: string }) => post(search(runId, "reply"), { question_id, ...answer });
/** No more questions: plan with what is known. */
export const skipQuestions = (runId: string) => post(search(runId, "skip"));
export const beginCalls = (runId: string) => post(search(runId, "start"));
export const answerProposal = (runId: string, proposal_id: string, accepted: boolean) => post(search(runId, "answer"), { proposal_id, accepted });
/** This shop's call comes to the visitor. The new token may publish a microphone. */
export const takeCall = (runId: string, lead_id: string) => post<{ live?: LiveRoom | null }>(search(runId, "take"), { lead_id });
export const stopSearch = (runId: string) => post(search(runId, "stop"));
