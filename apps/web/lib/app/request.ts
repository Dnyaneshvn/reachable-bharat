/** Asking for a real call, without the browser: what is sent, and how the backend's answers are said. Pure. */
import type { CallAsk, RequestStatus, Status } from "@/lib/live/requests.ts";

export interface Form { name: string; email: string; item: string; budget: string; tick: boolean }
export interface Context { shop_osm_id: string; place: CallAsk["place"]; lang: string }

/** Nothing is sent without the tick: null, and the form says why. */
export function requestBody(form: Form, ctx: Context, invited = false): CallAsk | null {
  if (form.tick !== true) return null;
  const name = form.name.trim(), email = form.email.trim(), item = form.item.trim();
  if (!name || (!invited && !email) || !item) return null;
  const budget = Number(form.budget.replace(/[^\d]/g, ""));
  return {
    name, ...(email && { email }), item: item.slice(0, 100), place: ctx.place, shop_osm_id: ctx.shop_osm_id, consent: true, lang: ctx.lang,
    ...(budget > 0 && { budget_inr: budget }),
  };
}

/** The backend says why a request waits in English; the page says it in the buyer's language. */
const WHY: Record<string, "req.why.owner" | "req.why.agreed" | "req.why.number"> = {
  "Waiting for the owner to approve the call.": "req.why.owner",
  "We'll call when this shop has agreed to be called.": "req.why.agreed",
  "OpenStreetMap has no phone number for this shop, so we can't call it.": "req.why.number",
};
export const whyWaiting = (message: string) => WHY[message] ?? null;

const PROBLEMS = ["no_consent", "invalid_email", "invalid_shop", "daily_cap", "unknown_shop", "shops_unavailable"] as const;
export type Problem = (typeof PROBLEMS)[number] | "offline";
export const problemOf = (code: string): Problem => (PROBLEMS as readonly string[]).includes(code) ? (code as Problem) : "offline";

const REFUSALS = ["unauthorized", "number_not_allowed", "real_calls_off", "not_configured", "daily_cap", "no_number", "not_waiting", "call_failed", "needs_place", "already_answered"] as const;
export type Refusal = (typeof REFUSALS)[number] | "offline";
export const refusalOf = (code: string): Refusal => (REFUSALS as readonly string[]).includes(code) ? (code as Refusal) : "offline";

/** The steps a request goes through, and how far this one has come. Declined and not reached end it early. */
export const STEPS = ["waiting", "approved", "calling", "done"] as const;
export function stepOf(status: Status): { reached: number; end: "declined" | "failed" | null } {
  if (status === "declined") return { reached: 0, end: "declined" };
  if (status === "failed") return { reached: 3, end: "failed" };
  return { reached: STEPS.indexOf(status), end: null };
}

/** Still moving: look again soon. */
export const settled = (status: Status) => status === "declined" || status === "done" || status === "failed";

/** Found only within the limit, as everywhere else. */
export function endOfRequest(r: Pick<RequestStatus, "budget_inr" | "result">): "found" | "over" | "none" | "unreached" | null {
  const out = r.result;
  if (!out) return null;
  if (!out.reached) return "unreached";
  if (out.has_item !== "yes") return "none";
  return r.budget_inr !== null && out.price_inr !== null && out.price_inr > r.budget_inr ? "over" : "found";
}
