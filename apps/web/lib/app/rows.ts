/** A search as the lines of a page: one a shop, in the order they are called. Pure. */
import { activeCall, leads, openProposal, type CallState, type LeadView, type RunState } from "@reachable/run";
import { phase } from "@/lib/run/phase.ts";

export type Stage = "reading" | "asking" | "plan" | "live" | "gate" | "result";

export function stageOf(state: RunState): Stage {
  if (openProposal(state)) return "gate";
  if (state.ended || state.summary) return "result";
  if (state.calls.length > 0) return "live";
  if (state.brief && state.leads.length > 0) return "plan";
  return state.questions.length > 0 ? "asking" : "reading";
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

/** A name as heard on a call is spelled as it sounded: "Ranwata" for "Ranvata", "Dongarmaatha" for "Dongarmatha". */
const sound = (name: string) => name.toLowerCase().replace(/w/g, "v").replace(/[aeiouyh\s.&-]/g, "").replace(/(.)\1+/g, "$1");
/** What the agent writes down when nobody said where the shop is. */
const NOWHERE = /^(not (specified|mentioned|given|known)|unknown|none|n\/?a)\.?$/i;

/** Shops somebody named that aren't on the list: too far to call without asking. */
export function named(state: RunState): Named[] {
  const known = new Set(state.leads.map((l) => l.shop.name));
  const left = state.referrals.filter((r) => !known.has(r.name));
  const unclear: typeof left = [];
  // The list says who passed a shop on. First the names that sound the same, whoever's they are.
  const passed = state.leads.filter((l) => l.referred_by);
  const matched = new Set<string>();
  for (const r of left) {
    const lead = passed.find((l) => l.referred_by === r.from_lead_id && sound(l.shop.name) === sound(r.name));
    if (lead) matched.add(lead.lead_id);
    else unclear.push(r);
  }
  // Written in another script a name can't be compared. If every shop this one passed on is on the list, so is this name.
  const from = (id: string) => [
    unclear.filter((r) => r.from_lead_id === id).length,
    passed.filter((l) => l.referred_by === id && !matched.has(l.lead_id) && !state.referrals.some((r) => r.name === l.shop.name)).length,
  ] as const;
  return unclear
    .filter((r) => { const [names, shops] = from(r.from_lead_id); return shops < names; })
    .map((r) => ({ name: r.name, hint: r.place_hint && !NOWHERE.test(r.place_hint.trim()) ? r.place_hint : undefined, from: r.from_lead_id }));
}
