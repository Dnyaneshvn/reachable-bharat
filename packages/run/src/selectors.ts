import type { CallState, ProposalState, QuestionState, RunState } from "./reduce";
import type { LeadAdded, VerdictSet } from "./types";

export type Stage = "briefing" | "searching" | "calling" | "paused" | "summarising" | "done";
export type ShopState = "unreached" | "dialing" | "connected" | "yes" | "no" | "unknown";

export interface LeadView extends LeadAdded {
  /** The latest verdict, or null if no call to this shop has been judged yet. */
  verdict: VerdictSet | null;
}

export interface Coverage {
  /** Shops where somebody picked up and talked, on any attempt. */
  reached: number;
  /** Shops called at least once. */
  tried: number;
  /** Shops known so far. */
  total: number;
}

/** The proposal the buyer still has to answer. `run.ended` closes it: nothing is left to decide. */
export function openProposal(state: RunState): ProposalState | null {
  if (state.ended) return null;
  return state.proposals.findLast((p) => p.accepted === null) ?? null;
}

/** The question the buyer still has to answer, before there is a plan. The stage stays `briefing`. */
export function openQuestion(state: RunState): QuestionState | null {
  if (state.ended || state.brief) return null;
  return state.questions.findLast((q) => q.reply === null) ?? null;
}

/** `paused` is checked first on purpose: the UI must never show activity while the buyer is deciding. */
export function stage(state: RunState): Stage {
  if (openProposal(state)) return "paused";
  if (state.ended) return "done";
  if (state.summary) return "summarising";
  if (activeCall(state)) return "calling";
  return state.brief ? "searching" : "briefing";
}

/** The call in progress. Always null while paused. */
export function activeCall(state: RunState): CallState | null {
  if (state.ended || openProposal(state)) return null;
  return state.calls.findLast((c) => c.ended === null) ?? null;
}

/** In the order they were added. */
export function leads(state: RunState): LeadView[] {
  return state.leads.map((lead) => ({ ...lead, verdict: state.verdicts[lead.lead_id] ?? null }));
}

export function coverage(state: RunState): Coverage {
  const tried = new Set(state.calls.map((c) => c.lead_id));
  const reached = new Set(state.calls.filter((c) => c.ended?.reached).map((c) => c.lead_id));
  return { reached: reached.size, tried: tried.size, total: state.leads.length };
}

// `unknown` sits above `no`: a shop we never reached may still have the item.
const RANK = { yes: 0, unknown: 1, no: 2 } as const;

/** Has it first, then by `p_yes`, then nearest. Missing values go last; ties keep the order added. */
export function ranked(state: RunState): LeadView[] {
  const tier = (l: LeadView) => RANK[l.verdict?.has_item ?? "unknown"];
  const p = (l: LeadView) => l.verdict?.p_yes ?? -1;
  const km = (l: LeadView) => l.road_km ?? Number.MAX_VALUE;
  return leads(state).sort((a, b) => tier(a) - tier(b) || p(b) - p(a) || km(a) - km(b));
}

/** What the map shows for one shop. */
export function shopState(state: RunState, leadId: string): ShopState {
  const active = activeCall(state);
  if (active?.lead_id === leadId) return active.status === "connected" ? "connected" : "dialing";
  const verdict = state.verdicts[leadId];
  if (verdict) return verdict.has_item;
  // Called but not judged yet: we don't know, which is not the same as "no".
  return state.calls.some((c) => c.lead_id === leadId) ? "unknown" : "unreached";
}
