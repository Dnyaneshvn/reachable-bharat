/**
 * Asking for a real shop to be rung, its status, and the owner's yes or no (docs/API.md, "Real calls on request").
 * The status token and the owner key travel in headers only, never in a URL: a query string ends up in logs.
 */
import { call } from "./api.ts";
import { inviteHeaders, type Invite } from "./invites.ts";

export interface CallAsk {
  name: string;
  email?: string;
  item: string;
  budget_inr?: number;
  place: { label: string; lat: number; lng: number; state?: string };
  /** A Real-shops `id` from `/api/area`. The number is looked up by the backend, never sent from here. */
  shop_osm_id: string;
  /** Exactly `true`, from the tick. */
  consent: true;
  lang?: string;
}

export interface Sent { id: string; status: Status; message: string; status_url: string; token: string }

export type Status = "waiting" | "approved" | "calling" | "declined" | "done" | "failed";

export interface Outcome {
  line: string;
  lang: string;
  has_item: "yes" | "no" | "unknown";
  price_inr: number | null;
  reached: boolean;
  transcript: { speaker: "agent" | "shop"; text: string }[];
}

export interface RequestStatus {
  id: string;
  status: Status;
  message: string;
  created_at: string;
  expires_at: string;
  item: string;
  budget_inr: number | null;
  place: string;
  shop: { name: string; address: string | null };
  language: string;
  result?: Outcome;
  /** A shopkeeper on the call sent us to another shop: ring it? Open until the buyer answers. */
  referrals?: Referral[];
}

export interface Spot { name: string; lat: number; lng: number; approx?: boolean; unlocated?: boolean }
export interface Referral { proposal_id: string; message: string; message_en?: string | null; place?: Spot | null; heard?: string | null; candidates?: Spot[] | null }

/** The buyer's answer. A place is one of the offered `candidates`, by index, or typed: never both. */
export type Said = { proposal_id: string; accepted: false } | { proposal_id: string; accepted: true; choice?: number; place?: string };
export interface Answered {
  accepted: boolean;
  place?: Spot;
  /** A yes is a new request, with its own link; `id: null` when the shop couldn't be found. */
  request?: { id: string | null; status: string | null; message: string; status_url?: string; token?: string } | null;
}

export interface Waiting {
  id: string;
  created_at: string;
  status: Status;
  name: string;
  item: string;
  budget_inr: number | null;
  place: string;
  language: string;
  run_id: string | null;
  source: "buyer" | "referral";
  message: string;
  shop: { osm_id: string; name: string; address: string | null };
  callable: boolean;
  canStop?: boolean;
  invite_label?: string | null;
}

// An invited POST can include an OSM lookup and call placement before returning its one status link.
export const CALL_TIMEOUT_MS = 90_000;
const at = (id: string) => `/api/requests/${encodeURIComponent(id)}`;
const owner = (key: string) => ({ authorization: `Bearer ${key}` });

export const askForCall = (body: CallAsk) => call<Sent>("/api/requests", {
  method: "POST", headers: { ...inviteHeaders(), "content-type": "application/json" }, body: JSON.stringify(body),
}, CALL_TIMEOUT_MS);
export const requestStatus = (id: string, token: string) => call<RequestStatus>(at(id), { headers: { "x-request-token": token } });
export const answerRequest = (id: string, token: string, said: Said) =>
  call<Answered>(`${at(id)}/answer`, { method: "POST", headers: { ...inviteHeaders(), "x-request-token": token, "content-type": "application/json" }, body: JSON.stringify(said) }, CALL_TIMEOUT_MS);

/** Only what the page shows: the number, even masked, is left behind. */
export async function waitingList(key: string): Promise<Waiting[]> {
  const { requests } = await call<{ requests: (Waiting & { shop: Waiting["shop"] & { phone_masked?: unknown } })[] }>("/api/owner/requests", { headers: owner(key) });
  return requests.map(({ shop: { osm_id, name, address, phone_masked }, ...r }) => ({ ...r, canStop: !!phone_masked, shop: { osm_id, name, address } }));
}

export const approve = (key: string, id: string) =>
  call<{ id: string; status: "calling"; run_id: string; max_duration_s: number }>(`/api/owner/requests/${encodeURIComponent(id)}/approve`, { method: "POST", headers: owner(key) });
export const decline = (key: string, id: string) =>
  call<{ id: string; status: "declined" }>(`/api/owner/requests/${encodeURIComponent(id)}/decline`, { method: "POST", headers: owner(key) });

/** `/request/{id}#t=<token>`: the token from the fragment, which no server ever sees. */
export function tokenOf(hash: string): string | null {
  const t = new URLSearchParams(hash.replace(/^#/, "")).get("t");
  return t && /^[\w-]{16,}$/.test(t) ? t : null;
}

/** The owner's yes or no to a shop a shopkeeper sent us to. A yes rings nobody: it becomes a request. */
export const answerReferral = (key: string, runId: string, proposal_id: string, accepted: boolean) =>
  call<unknown>(`/api/phone/runs/${encodeURIComponent(runId)}/answer`, {
    method: "POST", headers: { ...owner(key), "content-type": "application/json" }, body: JSON.stringify({ proposal_id, accepted }),
  });

export type InviteSpec = Pick<Invite, "label" | "kind" | "per_day">;
export interface ListedInvite extends InviteSpec { id: string; calls_today: number; last_used_at: string | null; on: boolean }

const invites = "/api/owner/invites";
export const listInvites = async (key: string) =>
  (await call<{ invites: ListedInvite[] }>(invites, { headers: owner(key), cache: "no-store" })).invites;

export const createInvite = (key: string, spec: InviteSpec) =>
  call<{ id: string; link: string }>(invites, {
    method: "POST", headers: { ...owner(key), "content-type": "application/json" }, body: JSON.stringify(spec),
  });

export const switchOff = (key: string, id: string) =>
  call<{ on: false }>(`${invites}/${encodeURIComponent(id)}/off`, { method: "POST", headers: owner(key) });

export const stopShop = (key: string, request_id: string) =>
  call<{ ok: true }>("/api/owner/stops", {
    method: "POST", headers: { ...owner(key), "content-type": "application/json" }, body: JSON.stringify({ request_id }),
  });
