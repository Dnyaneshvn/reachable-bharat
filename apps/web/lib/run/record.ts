/**
 * The whole record of one search, in the order it happened, from its events and nothing else: what the agent didn't
 * record isn't here, and nothing is explained that it didn't say. Pure.
 */
import type { BriefSet, CallStatus, EndReason, LeadSource, ProposalKind, RunEvent, Shop, Speaker, VerdictSet } from "@reachable/run";

export interface Said { turn_id: string; speaker: Speaker; text: string; gloss_en?: string | undefined; lang: string }

export interface CallStep {
  kind: "call";
  call_id: string;
  lead_id: string;
  shop: Shop;
  source: LeadSource;
  /** The shop that named this one, as it was listed. */
  from?: Shop | undefined;
  road_km?: number | undefined;
  road_estimate?: boolean | undefined;
  attempt: number;
  /** From dialling to being picked up, or to giving up when nobody did. Null if neither was recorded. */
  rang_s: number | null;
  /** The last status the call had. */
  status: CallStatus | null;
  reached: boolean | null;
  duration_s: number | null;
  said: Said[];
  verdict: VerdictSet | null;
  /** The verdict's price is above the budget the brief was set with. */
  over: boolean;
  /** Shops named on this call. */
  named: { name: string; place_hint?: string | undefined }[];
}

export interface AskStep {
  kind: "ask";
  proposal_id: string;
  about: ProposalKind;
  message: string;
  message_en?: string | undefined;
  to?: string | undefined;
  new_leads?: number | undefined;
  /** What the buyer answered. Null: nobody had, yet. */
  accepted: boolean | null;
}

export interface Answered { question_id: string; text: string; text_en?: string | undefined; answer: string | null | undefined }

export interface Record {
  lang: string | undefined;
  /** The shops were simulated: `run.started` says so. */
  simulated: boolean;
  questions: Answered[];
  brief: BriefSet | null;
  steps: (CallStep | AskStep)[];
  end: { reason: EndReason | null; seconds: number | null; calls: number; summary: { text: string; text_en: string } | null } | null;
}

const between = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 1000));

export function recordOf(events: readonly RunEvent[]): Record {
  const out: Record = { lang: undefined, simulated: false, questions: [], brief: null, steps: [], end: null };
  const leads = new Map<string, Extract<RunEvent, { type: "lead.added" }>>();
  const calls = new Map<string, CallStep & { started: string }>();
  const asks = new Map<string, AskStep>();
  let started: string | null = null;
  let ended: { at: string; reason: EndReason } | null = null;
  let summary: { text: string; text_en: string } | null = null;
  for (const e of events) {
    switch (e.type) {
      case "run.started":
        started = e.at;
        out.lang = e.buyer_lang;
        out.simulated = e.synthetic_shopkeeper === true;
        break;
      case "brief.question":
        out.questions.push({ question_id: e.question_id, text: e.text, text_en: e.text_en, answer: undefined });
        break;
      case "brief.answer": {
        const q = out.questions.find((x) => x.question_id === e.question_id);
        if (q) q.answer = e.answer;
        break;
      }
      case "brief.set":
        out.brief = e;
        break;
      case "lead.added":
        leads.set(e.lead_id, e);
        break;
      case "call.started": {
        const lead = leads.get(e.lead_id);
        if (!lead) break;
        const step = {
          kind: "call" as const, started: e.at, call_id: e.call_id, lead_id: e.lead_id, shop: lead.shop, source: lead.source,
          from: lead.referred_by ? leads.get(lead.referred_by)?.shop : undefined, road_km: lead.road_km, road_estimate: lead.road_estimate,
          attempt: e.attempt, rang_s: null, status: null, reached: null, duration_s: null, said: [], verdict: null, over: false, named: [],
        };
        calls.set(e.call_id, step);
        out.steps.push(step);
        break;
      }
      case "call.status": {
        const call = calls.get(e.call_id);
        if (!call) break;
        call.status = e.status;
        if (e.status === "connected" && call.rang_s === null) call.rang_s = between(call.started, e.at);
        break;
      }
      case "call.turn": {
        const call = calls.get(e.call_id);
        if (!call) break;
        // A turn is sent again as it grows. The last version of it is what was said.
        const said = { turn_id: e.turn_id, speaker: e.speaker, text: e.text, gloss_en: e.gloss_en, lang: e.lang };
        const at = call.said.findIndex((s) => s.turn_id === e.turn_id);
        if (at === -1) call.said.push(said);
        else call.said[at] = said;
        break;
      }
      case "call.ended": {
        const call = calls.get(e.call_id);
        if (!call) break;
        call.reached = e.reached;
        call.duration_s = e.duration_s;
        if (call.rang_s === null && !e.reached) call.rang_s = between(call.started, e.at);
        break;
      }
      case "verdict.set": {
        const call = calls.get(e.call_id);
        if (!call) break;
        call.verdict = e;
        const budget = out.brief?.budget_inr;
        call.over = e.price_inr !== undefined && budget !== undefined && e.price_inr > budget;
        break;
      }
      case "referral.captured":
        calls.get(e.call_id)?.named.push({ name: e.name, place_hint: e.place_hint });
        break;
      case "proposal.raised": {
        const ask: AskStep = { kind: "ask", proposal_id: e.proposal_id, about: e.kind, message: e.message, message_en: e.message_en, to: e.to_area?.name, new_leads: e.new_leads, accepted: null };
        asks.set(e.proposal_id, ask);
        out.steps.push(ask);
        break;
      }
      case "proposal.answered": {
        const ask = asks.get(e.proposal_id);
        if (ask) ask.accepted = e.accepted;
        break;
      }
      case "summary.ready":
        summary = { text: e.text, text_en: e.text_en };
        break;
      case "run.ended":
        ended = { at: e.at, reason: e.reason };
        break;
      default:
        break;
    }
  }
  if (ended || summary) {
    out.end = { reason: ended?.reason ?? null, seconds: started && ended ? between(started, ended.at) : null, calls: calls.size, summary };
  }
  // Only the shape the page reads: the time a call started was for working out how long it rang.
  out.steps = out.steps.map((s) => (s.kind === "call" ? (({ started: _, ...rest }) => rest)(s as CallStep & { started: string }) : s));
  return out;
}

/** "1 min 53 s", or "48 s". */
export const minutes = (seconds: number, units: { min: string; s: string }) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m} ${units.min} ${s} ${units.s}` : `${s} ${units.s}`;
};
