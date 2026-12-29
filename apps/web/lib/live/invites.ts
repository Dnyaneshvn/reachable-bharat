import { ApiProblem, call } from "./api.ts";

export const INVITE_KEY = "reachable.invite";
export type Kind = "person" | "reviewers";
export interface Invite { label: string; kind: Kind; per_day: number; on: boolean; left_today: number }

export function keptInvite() {
  try { return localStorage.getItem(INVITE_KEY); } catch { return null; }
}

export function forgetInvite() {
  localStorage.removeItem(INVITE_KEY);
}

export function joinToken() {
  if (!location.hash) return keptInvite();
  const token = new URLSearchParams(location.hash.slice(1)).get("i");
  history.replaceState(history.state, "", location.pathname + location.search);
  return token && /^[\w-]+$/.test(token) ? token : null;
}

export function inviteHeaders(token = keptInvite()): Record<string, string> {
  return token ? { "X-Reachable-Invite": token } : {};
}

export async function checkInvite(token: string, current = () => true): Promise<Invite | null> {
  try {
    const info = await call<Invite>("/api/invites/me", { headers: inviteHeaders(token), cache: "no-store" });
    if (info.on) return info;
  } catch (error) {
    if (!(error instanceof ApiProblem && error.code === "not_found")) throw error;
  }
  if (current() && keptInvite() === token) forgetInvite();
  return null;
}

export async function join(token: string | null, current = () => true) {
  if (!token) return null;
  const info = await checkInvite(token, current);
  if (info && current()) localStorage.setItem(INVITE_KEY, token);
  return info;
}
