/** The few backend calls the browser makes. Shapes are in docs/API.md. */
import type { RunEvent } from "@reachable/run";

/** The longest `item` that `POST /api/try` takes. */
export const MAX_ITEM = 100;

const TIMEOUT_MS = 10_000;

export interface TryCall {
  run_id: string;
  live: { room: string; url: string; token: string; expires_at: string };
  max_duration_s: number;
}

/** `offline`: no backend, or it can't take calls. `busy`: too many calls from this address. */
export class ApiProblem extends Error {
  constructor(readonly kind: "offline" | "busy", readonly retryAfterS = 0) {
    super(kind);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
  if (!base) throw new ApiProblem("offline");
  let response: Response;
  try {
    response = await fetch(base + path, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new ApiProblem("offline");
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok && body) return body as T;
  const { error } = (body ?? {}) as { error?: { code?: string; retry_after_s?: number } };
  throw new ApiProblem(error?.code === "rate_limited" ? "busy" : "offline", error?.retry_after_s);
}

export const startTry = (body: { lang: string; item?: string }) =>
  call<TryCall>("/api/try", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const runEvents = async (runId: string, after = 0) =>
  (await call<{ events: RunEvent[] }>(`/api/runs/${encodeURIComponent(runId)}/events?after=${after}`)).events;
