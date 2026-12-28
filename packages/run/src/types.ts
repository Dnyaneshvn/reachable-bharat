/**
 * The run-event contract, v1. The agreement itself is docs/CONTRACT.md; this file is its TypeScript form.
 *
 * `schema/run-event.schema.json` is generated from this file, and the Python mirror
 * (apps/agent/reachable/events.py) is tested against that schema. After any change here, run
 * `npm run schema -w @reachable/run`.
 */

export type Lang =
  | "hi-IN" | "mr-IN" | "en-IN" | "bn-IN" | "gu-IN" | "kn-IN"
  | "ml-IN" | "od-IN" | "pa-IN" | "ta-IN" | "te-IN";

/**
 * A masked phone number. The pattern has room for five digits only, so a real number cannot validate.
 * @pattern ^\+91 [0-9]{2}••• ••[0-9]{3}$
 */
export type MaskedPhone = string;

export interface Place {
  name: string;
  /** @minimum -90
   *  @maximum 90 */
  lat: number;
  /** @minimum -180
   *  @maximum 180 */
  lng: number;
  /** Only roughly known: a landmark or a neighbourhood a shopkeeper named, not the shop's door. */
  approx?: boolean;
  /** Not known at all: `lat`/`lng` hold the run's area only because they are required. On the list, never on
   *  the map. */
  unlocated?: boolean;
}

export interface Area extends Place {
  /** @exclusiveMinimum 0 */
  radius_km: number;
}

export interface Shop {
  id: string;
  name: string;
  /** The name in the shop's own script, e.g. शिंदे ट्रेडर्स. */
  name_local?: string;
  kind?: string;
  place: Place;
  phone_masked?: MaskedPhone;
}

export interface Pick {
  lead_id: string;
  /** @minimum 0 */
  price_inr?: number;
  /** @minimum 0 */
  road_km?: number;
}

export type BriefSource = "text" | "voice" | "photo";
export type NeededBy = "today" | "tomorrow" | "week";
export type QuestionAbout = "size" | "budget" | "needed_by";
export type LeadSource = "buyer" | "map" | "referral";
export type CallStatus = "dialing" | "ringing" | "connected" | "no_answer" | "busy" | "failed";
export type Speaker = "agent" | "shop";
export type ToneStyle = "repair" | "brisk" | "calm_exit" | "grateful";
export type HasItem = "yes" | "no" | "unknown";
export type ProposalKind = "widen_area" | "change_item" | "over_budget" | "call_referral";
export type EndReason = "found" | "exhausted" | "declined" | "stopped";

interface Envelope {
  v: 1;
  run: string;
  /** @asType integer
   *  @minimum 1 */
  seq: number;
  /** ISO 8601, UTC.
   *  @format date-time
   *  @pattern Z$ */
  at: string;
}

export interface RunStarted extends Envelope {
  type: "run.started";
  buyer_lang: Lang;
  origin: Place;
  /** The shops in this run are simulated. Everything else about it is real. */
  synthetic_shopkeeper?: boolean;
  /** Not started by a buyer at the page: `cowork` is a repeat search run on a schedule. Show "Repeat search · Cowork". */
  started_by?: "cowork";
}

export interface QuestionOption {
  id: string;
  /** In the buyer's language, like `text`. */
  label: string;
  label_en?: string;
}

/** Asked before the plan, one at a time, and only if the answer could change which shop says yes. */
export interface BriefQuestion extends Envelope {
  type: "brief.question";
  question_id: string;
  about: QuestionAbout;
  text: string;
  text_en?: string;
  /** @minItems 2
   *  @maxItems 4 */
  options: QuestionOption[];
}

export interface BriefAnswer extends Envelope {
  type: "brief.answer";
  question_id: string;
  /** What they chose or typed. Null if they pressed "Search anyway", which also ends the questions. */
  answer: string | null;
  /** Left out if they typed something of their own. */
  option_id?: string;
}

export interface BriefSet extends Envelope {
  type: "brief.set";
  item: string;
  item_en?: string;
  must_have: string[];
  /** @minimum 0 */
  budget_inr?: number;
  needed_by?: NeededBy;
  area: Area;
  source: BriefSource;
}

export interface LeadAdded extends Envelope {
  type: "lead.added";
  lead_id: string;
  shop: Shop;
  source: LeadSource;
  referred_by?: string;
  /** @minimum 0 */
  road_km?: number;
  /** `road_km` is the straight line × 1.3, not a route: show "about". Only for a place chosen on the map. */
  road_estimate?: boolean;
}

export interface CallStarted extends Envelope {
  type: "call.started";
  call_id: string;
  lead_id: string;
  /** @asType integer
   *  @minimum 1 */
  attempt: number;
}

export interface CallStatusChanged extends Envelope {
  type: "call.status";
  call_id: string;
  status: CallStatus;
}

/** Who wrote an agent turn when Sarvam 105B didn't. */
export interface Backup {
  /** The open model on Token Factory, like "gemma4". */
  model: string;
  /** 105B failed, or hadn't started its reply in 2 s. */
  reason: "error" | "slow";
  /** Seconds from giving up on 105B to the backup's first words.
   *  @minimum 0 */
  wait_s: number;
}

export interface CallTurn extends Envelope {
  type: "call.turn";
  call_id: string;
  turn_id: string;
  speaker: Speaker;
  text: string;
  lang: Lang;
  gloss_en?: string;
  final: boolean;
  /** Agent turns only: Token Factory's backup wrote it, not Sarvam 105B. */
  backup?: Backup;
}

export interface ToneApplied extends Envelope {
  type: "tone.applied";
  call_id: string;
  /** The agent turn spoken in this style. The style is chosen before the reply is generated, so this
   *  event arrives before that turn's first `call.turn`. */
  turn_id: string;
  style: ToneStyle;
  reason: string;
}

export interface CallEnded extends Envelope {
  type: "call.ended";
  call_id: string;
  /** @minimum 0 */
  duration_s: number;
  reached: boolean;
}

export interface VerdictSet extends Envelope {
  type: "verdict.set";
  lead_id: string;
  call_id: string;
  has_item: HasItem;
  /** From Sarvam Prism. Null when nobody was reached.
   *  @minimum 0
   *  @maximum 1 */
  p_yes: number | null;
  /** @minimum 0 */
  price_inr?: number;
  note?: string;
}

/** What the agent said it heard, during a call to a phone through Voice Agents. Not a verdict: the
 *  `verdict.set` at the end of the call, judged from its transcript, is. Show it as "checking", if at all. */
export interface VerdictHint extends Envelope {
  type: "verdict.hint";
  lead_id: string;
  call_id: string;
  has_item: HasItem;
  /** @minimum 0 */
  price_inr?: number;
}

export interface ReferralCaptured extends Envelope {
  type: "referral.captured";
  call_id: string;
  from_lead_id: string;
  name: string;
  place_hint?: string;
  phone_masked?: MaskedPhone;
}

export interface ProposalRaised extends Envelope {
  type: "proposal.raised";
  proposal_id: string;
  kind: ProposalKind;
  message: string;
  message_en?: string;
  to_area?: Area;
  /** @asType integer
   *  @minimum 0 */
  new_leads?: number;
  /** `call_referral`: the referred lead to ring. */
  lead_id?: string;
  /** `call_referral`: where we think it is: matched (`approx`) or `unlocated`. */
  place?: Place;
  /** `call_referral`: the shopkeeper's words for the place, as speech recognition wrote them. */
  heard?: string;
  /** `call_referral`: places near the run it may be, to correct it to. */
  candidates?: Place[];
}

export interface ProposalAnswered extends Envelope {
  type: "proposal.answered";
  proposal_id: string;
  accepted: boolean;
  /** Answered by the rule for a run nobody watches (`run.started.started_by`), not by a person. Always declined. */
  automatic?: boolean;
  /** `call_referral`: the place the buyer chose, if not the one proposed. */
  place?: Place;
}

export interface SummaryReady extends Envelope {
  type: "summary.ready";
  lang: Lang;
  text: string;
  text_en: string;
  audio_url?: string;
  picks: Pick[];
}

export interface RunEnded extends Envelope {
  type: "run.ended";
  reason: EndReason;
}

export type RunEvent =
  | RunStarted
  | BriefQuestion
  | BriefAnswer
  | BriefSet
  | LeadAdded
  | CallStarted
  | CallStatusChanged
  | CallTurn
  | ToneApplied
  | CallEnded
  | VerdictSet
  | VerdictHint
  | ReferralCaptured
  | ProposalRaised
  | ProposalAnswered
  | SummaryReady
  | RunEnded;

export type RunEventType = RunEvent["type"];
