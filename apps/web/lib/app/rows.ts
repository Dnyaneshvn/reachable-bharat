/** A search as the lines of a page: one a shop, in the order they are called. Pure. */
import { activeCall, leads, openProposal, type CallState, type LeadView, type RunState } from "@reachable/run";
import { phase } from "@/lib/run/phase.ts";

export type Stage = "reading" | "plan" | "live" | "gate" | "result";

export function stageOf(state: RunState): Stage {
  if (openProposal(state)) return "gate";
  if (state.ended || state.summary) return "result";
  if (state.calls.length > 0) return "live";
  return state.brief && state.leads.length > 0 ? "plan" : "reading";
}

export interface Row {
  lead: LeadView;
  /** Its latest call. */
  call: CallState | null;
  /** `now` stays on a call that has just ended until the next one starts, so that its answer can be read. */
  when: "past" | "now" | "next";
}

export interface Named { name: string; hint: string | undefined; from: string }

/** The shops called, by when they were last called, then the ones still to come. */
export function rows(state: RunState): Row[] {
  const last = new Map(state.calls.map((c, i) => [c.lead_id, { call: c, i }] as const));
  const now = stageOf(state) === "live" && phase(state) !== "leaving" ? activeCall(state) ?? state.calls.at(-1) : null;
  return leads(state)
    .map((lead, i) => ({ lead, at: last.get(lead.lead_id), i }))
    .sort((a, b) => (a.at?.i ?? Infinity) - (b.at?.i ?? Infinity) || a.i - b.i)
    .map(({ lead, at }) => ({ lead, call: at?.call ?? null, when: !at ? "next" : at.call === now ? "now" : "past" }));
}

/** Shops somebody named that aren't on the list: too far to call without asking. */
export function named(state: RunState): Named[] {
  const known = new Set(state.leads.map((l) => l.shop.name));
  return state.referrals.filter((r) => !known.has(r.name)).map((r) => ({ name: r.name, hint: r.place_hint, from: r.from_lead_id }));
}
