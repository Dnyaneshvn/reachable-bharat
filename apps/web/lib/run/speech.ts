import type { CallState, CallTurn, RunEvent, Speaker } from "@reachable/run";
import type { Voices } from "./voices.ts";

/** One turn being spoken, in ms since the epoch on the run's own clock. */
export interface Speech {
  turn_id: string;
  speaker: Speaker;
  text: string;
  from: number;
  to: number;
}

interface Beat {
  /** End of this beat, as a fraction of the whole turn. */
  until: number;
  loud: number;
}

const MS_PER_BEAT = 165;
const splitter = new Intl.Segmenter("mr", { granularity: "grapheme" });
const beatsOf = new Map<string, { beats: Beat[]; weight: number }>();

/**
 * A turn's rhythm, from its written syllables. Devanagari graphemes are close to spoken syllables, so
 * "मच्छरदाणी" gives five beats. Recorded runs carry no audio; when a call has real levels, use those.
 */
function rhythm(text: string) {
  const known = beatsOf.get(text);
  if (known) return known;
  const raw: { weight: number; loud: number }[] = [];
  for (const { segment } of splitter.segment(text)) {
    if (/\s/.test(segment)) raw.push({ weight: 0.35, loud: 0.05 });
    else if (/[,;:]/.test(segment)) raw.push({ weight: 1, loud: 0 });
    else if (/[.?!।]/.test(segment)) raw.push({ weight: 1.8, loud: 0 });
    else if (/[a-z]/i.test(segment)) raw.push({ weight: 0.42, loud: /[aeiou]/i.test(segment) ? 0.85 : 0.5 });
    else raw.push({ weight: 1, loud: 0.45 + 0.55 * (((segment.codePointAt(0)! * 37 + segment.length * 53) % 100) / 100) });
  }
  while (raw.length > 1 && raw.at(-1)!.loud === 0) raw.pop();
  const weight = raw.reduce((sum, b) => sum + b.weight, 0) || 1;
  let done = 0;
  const made = { weight, beats: raw.map((b) => ({ until: (done += b.weight) / weight, loud: b.loud })) };
  beatsOf.set(text, made);
  return made;
}

const spokenMs = (text: string) => rhythm(text).weight * MS_PER_BEAT;

/**
 * When each turn was spoken. An agent turn's `at` is when it starts; a shop turn's final `at` is when it
 * ends (backend-01 handoff). The other end is estimated from the text and never overlaps the next turn.
 * Where the run has voices, they say it exactly.
 */
export function speeches(events: readonly RunEvent[], call: CallState, voices?: Voices | null): Speech[] {
  const heard = new Map<string, number>();
  for (const e of events) {
    if (e.type !== "call.turn" || e.call_id !== call.call_id || heard.has(e.turn_id)) continue;
    heard.set(e.turn_id, Date.parse(e.at) - (e.speaker === "shop" ? spokenMs(e.text) : 0));
  }
  const ended = call.ended ? Date.parse(call.ended.at) : Infinity;
  const out: Speech[] = [];
  for (const turn of call.turns) {
    const at = Date.parse(turn.at);
    const before = out.at(-1);
    const span = turn.speaker === "agent"
      ? { from: at, to: at + spokenMs(turn.text) }
      : { from: Math.max(heard.get(turn.turn_id) ?? at, before?.speaker === "shop" ? before.to : -Infinity), to: at };
    if (before && before.to > span.from - 120) before.to = Math.max(before.from + 200, span.from - 120);
    out.push({ turn_id: turn.turn_id, speaker: turn.speaker, text: turn.text, from: span.from, to: Math.min(span.to, ended) });
  }
  return voices ? out.map((s) => ({ ...s, ...ends(voices, s.turn_id) })) : out;
}

function ends(voices: Voices, turn: string) {
  const span = voices.turns.get(turn);
  return span?.voiced ? { from: span.from, to: span.to } : undefined;
}

/** Loudness from 0 to 1 at time `t`. Zero outside the turn. */
export function levelAt(speech: Speech, t: number): number {
  if (t < speech.from || t >= speech.to) return 0;
  const part = (t - speech.from) / (speech.to - speech.from);
  const { beats } = rhythm(speech.text);
  let start = 0;
  for (const beat of beats) {
    if (part < beat.until) {
      const inside = (part - start) / (beat.until - start);
      return beat.loud * (0.3 + 0.7 * Math.sin(Math.PI * inside));
    }
    start = beat.until;
  }
  return 0;
}

export const isLive = (turn: CallTurn, spoken: Speech | undefined, now: number) =>
  !turn.final || (spoken !== undefined && now < spoken.to);
