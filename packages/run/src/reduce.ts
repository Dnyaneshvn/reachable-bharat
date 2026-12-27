import type {
  BriefAnswer, BriefQuestion, BriefSet, CallEnded, CallStatus, CallTurn, LeadAdded, ProposalRaised, ReferralCaptured, RunEnded,
  RunEvent, RunStarted, SummaryReady, ToneApplied, VerdictSet,
} from "./types";

export interface CallState {
  call_id: string;
  lead_id: string;
  attempt: number;
  started_at: string;
  /** Null between `call.started` and the first `call.status`. */
  status: CallStatus | null;
  /** In the order the turns began. A partial is replaced in place by later text for the same turn. */
  turns: CallTurn[];
  /** Keyed by the agent turn it applies to; may be present before that turn is. */
  tones: Record<string, ToneApplied>;
  ended: CallEnded | null;
}

export interface ProposalState extends ProposalRaised {
  /** Null until the buyer answers. */
  accepted: boolean | null;
}

export interface QuestionState extends BriefQuestion {
  /** Null until the buyer answers or skips. `reply.answer` is null if they skipped. */
  reply: BriefAnswer | null;
}

export interface RunState {
  /** Every event applied so far, in `seq` order, without duplicates. */
  events: readonly RunEvent[];
  started: RunStarted | null;
  /** Asked before the plan, in order. Often empty. */
  questions: QuestionState[];
  /** The latest brief: the buyer may edit it. */
  brief: BriefSet | null;
  leads: LeadAdded[];
  calls: CallState[];
  /** Latest verdict per `lead_id`. */
  verdicts: Record<string, VerdictSet>;
  referrals: ReferralCaptured[];
  proposals: ProposalState[];
  summary: SummaryReady | null;
  ended: RunEnded | null;
}

export function initialState(): RunState {
  return {
    events: [],
    started: null,
    questions: [],
    brief: null,
    leads: [],
    calls: [],
    verdicts: {},
    referrals: [],
    proposals: [],
    summary: null,
    ended: null,
  };
}

/**
 * Pure. Applying the same event twice changes nothing (same object back).
 *
 * The state is always the fold of the events in `seq` order, whatever order they arrive in. A late joiner
 * can get live event 50 before its backfill of 1–49, so an event that arrives late triggers a refold.
 */
export function reduce(state: RunState, event: RunEvent): RunState {
  const { events } = state;
  const last = events.at(-1);
  if (last === undefined || event.seq > last.seq) {
    return { ...apply(state, event), events: [...events, event] };
  }
  const at = events.findIndex((e) => e.seq >= event.seq);
  if (events[at]?.seq === event.seq) return state;

  const ordered = events.toSpliced(at, 0, event);
  return { ...ordered.reduce(apply, initialState()), events: ordered };
}

export function reduceAll(events: Iterable<RunEvent>, from: RunState = initialState()): RunState {
  let state = from;
  for (const event of events) state = reduce(state, event);
  return state;
}

function apply(state: RunState, event: RunEvent): RunState {
  switch (event.type) {
    case "run.started":
      return { ...state, started: event };
    case "brief.question": {
      const question: QuestionState = { ...event, reply: null };
      return { ...state, questions: upsert(state.questions, question, (q) => q.question_id === event.question_id) };
    }
    case "brief.answer":
      return {
        ...state,
        questions: state.questions.map((q) => (q.question_id === event.question_id ? { ...q, reply: event } : q)),
      };
    case "brief.set":
      return { ...state, brief: event };
    case "lead.added":
      return { ...state, leads: upsert(state.leads, event, (l) => l.lead_id === event.lead_id) };
    case "call.started": {
      const { call_id, lead_id, attempt, at } = event;
      const call: CallState = {
        call_id, lead_id, attempt, started_at: at, status: null, turns: [], tones: {}, ended: null,
      };
      return { ...state, calls: upsert(state.calls, call, (c) => c.call_id === call_id) };
    }
    case "call.status":
      return updateCall(state, event.call_id, (c) => ({ ...c, status: event.status }));
    case "call.turn":
      return updateCall(state, event.call_id, (c) => {
        const before = c.turns.find((t) => t.turn_id === event.turn_id);
        if (before?.final && !event.final) return c;
        return { ...c, turns: upsert(c.turns, event, (t) => t.turn_id === event.turn_id) };
      });
    case "tone.applied":
      return updateCall(state, event.call_id, (c) => ({
        ...c, tones: { ...c.tones, [event.turn_id]: event },
      }));
    case "call.ended":
      return updateCall(state, event.call_id, (c) => ({ ...c, ended: event }));
    case "verdict.set":
      return { ...state, verdicts: { ...state.verdicts, [event.lead_id]: event } };
    case "verdict.hint":
      // Only in `events`: the verdict is `verdict.set`, and a guess must never pass for one.
      return state;
    case "referral.captured":
      return { ...state, referrals: [...state.referrals, event] };
    case "proposal.raised": {
      const proposal: ProposalState = { ...event, accepted: null };
      return {
        ...state,
        proposals: upsert(state.proposals, proposal, (p) => p.proposal_id === event.proposal_id),
      };
    }
    case "proposal.answered":
      return {
        ...state,
        proposals: state.proposals.map((p) =>
          p.proposal_id === event.proposal_id ? { ...p, accepted: event.accepted } : p,
        ),
      };
    case "summary.ready":
      return { ...state, summary: event };
    case "run.ended":
      return { ...state, ended: event };
    default:
      event satisfies never;
      // A newer agent may send types this build doesn't know. Skip them; don't take the page down.
      return state;
  }
}

function upsert<T>(list: T[], item: T, same: (other: T) => boolean): T[] {
  const at = list.findIndex(same);
  return at === -1 ? [...list, item] : list.with(at, item);
}

function updateCall(state: RunState, callId: string, update: (call: CallState) => CallState): RunState {
  return { ...state, calls: state.calls.map((c) => (c.call_id === callId ? update(c) : c)) };
}
