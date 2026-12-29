import { ApiProblem, call, post } from "./api.ts";
import { join, keptInvite, type Kind } from "./invites.ts";
import { tokenOf } from "./requests.ts";

export type Category = "tester" | "real_search";
interface AccessRow {
  id: string;
  name: string;
  note?: string | null;
  place?: string | null;
  created_at: string;
  status: "waiting" | "approved" | "declined";
  approved_at?: string;
  invite_label?: string;
}
export interface Approval {
  status: "approved";
  invite_link: string;
  name: string;
  email: string;
  kind: Kind;
  per_day: number;
}
type AccessStatus = { status: "waiting" | "declined"; message: string }
  | { status: "approved"; message: string; invite_token: string; kind: Kind; per_day: number };

export function accessBody(name: string, email: string, note: string, consent: boolean, place = "") {
  if (consent !== true || !name.trim() || !email.trim() || note.length > 300 || place.length > 80) return null;
  return { name: name.trim(), email: email.trim(), ...(note.trim() && { note: note.trim() }), ...(place.trim() && { place: place.trim() }), consent };
}

export const requestAccess = (body: NonNullable<ReturnType<typeof accessBody>>) =>
  post<{ id: string; token: string; status_url: string; position?: number }>("/api/access", body);

export function accessToken() {
  const token = tokenOf(location.hash);
  if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
  return token;
}

export async function readAccess(id: string, token: string, current: () => boolean) {
  const result = await call<AccessStatus>(`/api/access/${encodeURIComponent(id)}`, {
    headers: { "X-Request-Token": token }, cache: "no-store",
  });
  if (result.status !== "approved") return { status: result.status };
  const invite = current() && await join(result.invite_token, current);
  return invite ? { status: "approved" as const, limit: invite.per_day } : { status: "invalid" as const };
}

const owner = (key: string) => ({ authorization: `Bearer ${key}` });
export async function ownerAccess(key: string) {
  const { requests } = await call<{ requests: AccessRow[] }>("/api/owner/access", { headers: owner(key), cache: "no-store" });
  // Pick fields explicitly so contacts can only reach the one-time approval card.
  return requests.filter(r => r.status !== "declined").map(({ id, name, note, place, created_at, status, approved_at, invite_label }) =>
    ({ id, name, note, place, created_at, status, approved_at, invite_label }));
}

export const decideAccess = (key: string, id: string, category: Category | null) =>
  call<Approval | { status: "declined" }>(`/api/owner/access/${encodeURIComponent(id)}/${category ? "approve" : "decline"}`, {
    method: "POST", headers: { ...owner(key), "content-type": "application/json" },
    body: JSON.stringify(category ? { category } : {}),
  });

export function fullInvite(link: string) {
  const origin = typeof location !== "undefined" && location.protocol === "https:" ? location.origin : "https://reachable-bharat.vercel.app";
  return new URL(link, origin).href;
}

export function inviteMessage(approval: Approval) {
  return `Hi ${approval.name}, you're in! Here's your Reachable invite: ${fullInvite(approval.invite_link)}. It gives you ${approval.per_day} real calls a day. — Dnyanesh`;
}

export const WAITLIST = "reachable.waitlist";
export const INVITE_RECOVERED = "reachable:invite-recovered";

export function rememberAccess({ id, token }: { id: string; token: string }) {
  try {
    localStorage.setItem(WAITLIST, JSON.stringify({ id, token }));
    return true;
  } catch { return false; }
}

export function savedAccess() {
  try {
    const { id, token } = JSON.parse(localStorage.getItem(WAITLIST) ?? "{}");
    if (typeof id === "string" && id && typeof token === "string" && token) return { id, token };
  } catch { /* Private storage may be unavailable. */ }
  return null;
}

export function clearAccess(id: string, token: string) {
  const saved = savedAccess();
  if (saved?.id === id && saved.token === token) localStorage.removeItem(WAITLIST);
}

/** A delayed response must not replace an invite or a newer signup from another tab. */
export async function recoverAccess(active = () => true) {
  const saved = savedAccess();
  if (!saved || keptInvite()) return;
  const { id, token } = saved;
  const current = () => active() && !keptInvite() && savedAccess()?.token === token;
  try {
    const state = await readAccess(id, token, current);
    if (!active() || savedAccess()?.token !== token) return;
    if (state.status === "waiting") return state;
    if (state.status !== "approved" && keptInvite()) return;
    clearAccess(id, token);
    return state;
  } catch (error) {
    // A transient failure should leave the backup intact for the next visit.
    if (current() && error instanceof ApiProblem && error.code === "not_found") clearAccess(id, token);
  }
}
