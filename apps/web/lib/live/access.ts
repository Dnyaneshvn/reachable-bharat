import { call, post } from "./api.ts";
import { join, type Kind } from "./invites.ts";
import { tokenOf } from "./requests.ts";

export type Category = "tester" | "real_search";
export interface AccessRow { id: string; name: string; note?: string | null; created_at: string; status: "waiting" | "approved" | "declined" }
type AccessStatus = { status: "waiting" | "declined"; message: string }
  | { status: "approved"; message: string; invite_token: string; kind: Kind; per_day: number };

export function accessBody(name: string, email: string, note: string, consent: boolean) {
  if (consent !== true || !name.trim() || !email.trim() || note.length > 300) return null;
  return { name: name.trim(), email: email.trim(), ...(note.trim() && { note: note.trim() }), consent };
}

export const requestAccess = (body: NonNullable<ReturnType<typeof accessBody>>) =>
  post<{ status_url: string }>("/api/access", body);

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
export async function waitingAccess(key: string) {
  const { requests } = await call<{ requests: AccessRow[] }>("/api/owner/access", { headers: owner(key), cache: "no-store" });
  return requests.filter(r => r.status === "waiting").map(({ id, name, note, created_at }) => ({ id, name, note, created_at }));
}

export const decideAccess = (key: string, id: string, category: Category | null) =>
  call(`/api/owner/access/${encodeURIComponent(id)}/${category ? "approve" : "decline"}`, {
    method: "POST", headers: { ...owner(key), "content-type": "application/json" },
    body: JSON.stringify(category ? { category } : {}),
  });
