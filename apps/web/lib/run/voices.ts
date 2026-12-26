import type { RunEvent, Speaker } from "@reachable/run";
import type { Pace } from "./clock.ts";

/** `public/voices/<run>/cues.json`, written by the backend. Times are in ms since the call was picked up. */
export interface Cues {
  run: string;
  /** Read aloud afterwards, or kept from the call itself. */
  source: "bulbul" | "recorded";
  calls: Record<string, {
    /** WebM with Opus. Null when nothing in the call may be heard. */
    file: string | null;
    /** The same for browsers that can't play that. */
    file_m4a?: string | null;
    duration_ms: number;
    turns: { turn_id: string; speaker: Speaker; start_ms: number; end_ms: number; voiced: boolean }[];
  }>;
}

/** When a turn is heard, in ms since the epoch on the run's clock. */
export interface Span {
  from: number;
  to: number;
  speaker: Speaker;
  /** False where a visitor spoke: people aren't recorded. Then `from` and `to` are the same, and the text keeps its time. */
  voiced: boolean;
  /** Whom the page may name for the silence: only when it is known. */
  visitor: boolean;
}

export interface CallVoice {
  /** The file, best first. Empty when nothing may be heard. */
  urls: string[];
  /** The run's time at which the file starts. */
  from: number;
  to: number;
  turns: Span[];
}

export interface Voices {
  calls: ReadonlyMap<string, CallVoice>;
  turns: ReadonlyMap<string, Span>;
  /** What each turn that can be heard came to say, by its ID. */
  words: ReadonlyMap<string, string>;
}

/** Where a recording's voices are served from. */
export const voicesAt = (id: string) => `/voices/${id}`;

export interface VoicedRun {
  events: readonly RunEvent[];
  voices: Voices | null;
}

/**
 * Puts a run on the clock of its voices. A voice can take longer than the call did, and then everything after it waits:
 * the words, the verdict and the calls that follow. So text, waveforms, map and sound need only one clock.
 */
export function withVoices(events: readonly RunEvent[], cues: Cues | null, base: string): VoicedRun {
  if (!cues) return { events, voices: null };
  const calls = new Map<string, CallVoice>();
  const turns = new Map<string, Span>();
  const words = new Map(events.flatMap((e) => (e.type === "call.turn" && e.final ? [[e.turn_id, e.text] as const] : [])));
  const begun = new Set<string>();
  let late = 0;
  let last = -Infinity;
  const moved = events.map((e) => {
    const was = Date.parse(e.at);
    let at = Math.max(was + late, last);
    if (e.type === "call.status" && e.status === "connected") {
      const said = cues.calls[e.call_id];
      if (said) {
        const spans = said.turns.map((c) => ({ from: at + c.start_ms, to: at + c.end_ms, speaker: c.speaker, voiced: c.voiced,
          // In a kept call, a line can also be unheard because nothing was picked up. A visitor's call has no file at all.
          visitor: !c.voiced && c.speaker === "shop" && (cues.source === "bulbul" || !said.file) }));
        said.turns.forEach((c, i) => turns.set(c.turn_id, spans[i]!));
        calls.set(e.call_id, { urls: [said.file, said.file_m4a].flatMap((f) => (f ? `${base}/${f}` : [])), from: at, to: at + said.duration_ms, turns: spans });
      }
    }
    if (e.type === "call.turn") {
      const span = turns.get(e.turn_id);
      // The agent's words are shown as it starts to say them. A shopkeeper is marked as speaking from their first sound,
      // which is well before the recogniser's first guess, and their words are shown once they have been said.
      if (span?.voiced && e.speaker === "shop" && !e.final && !begun.has(e.turn_id)) at = Math.max(last, span.from);
      else if (span?.voiced) at = Math.max(at, e.speaker === "shop" && e.final ? span.to : span.from);
      begun.add(e.turn_id);
    }
    if (e.type === "call.ended") {
      at = Math.max(at, ...(calls.get(e.call_id)?.turns.map((s) => s.to) ?? []));
      late = Math.max(late, at - was);
    }
    last = at;
    return at === was ? e : { ...e, at: new Date(at).toISOString() };
  });
  // Whoever can't be heard is read, as before.
  for (const [id, span] of turns) if (!span.voiced) words.delete(id);
  return { events: moved, voices: { calls, turns, words } };
}

export const steady = (rate: number): Pace => () => ({ rate, until: Infinity });

/** How much faster than the chosen speed a pause goes by, once that is above 1×. */
const SKIP = 6;

/** Voices are always heard at 1×. A higher speed runs through the pauses between them instead. */
export function voicePace(voices: Voices, speed: number): Pace {
  if (speed <= 1) return steady(speed);
  const parts = [...voices.calls.values()].filter((c) => c.urls.length > 0).flatMap((c) => {
    const heard = c.turns.filter((s) => s.voiced && s.to > s.from);
    // Somebody who isn't heard still has to be read.
    const read = (from: number, to: number) => c.turns.some((s) => !s.voiced && s.from >= from && s.from <= to);
    return heard.map((s, i) => ({ from: s.from, to: s.to, first: i === 0, start: c.from, read: i > 0 && read(heard[i - 1]!.to, s.from) }));
  });
  return (t) => {
    const next = parts.find((p) => p.to > t);
    if (!next) return { rate: speed, until: Infinity };
    if (t >= next.from) return { rate: 1, until: next.to };
    // Before the first word there is the ringing, and before that whatever came between two calls.
    if (next.first) return t < next.start ? { rate: speed, until: next.start } : { rate: 1, until: next.from };
    return { rate: next.read ? speed : speed * SKIP, until: next.from };
  };
}

/** A recording and its voices, for the browser. Without its voices it is still a recording. */
export async function fetchRecording(id: string, voiced: boolean): Promise<VoicedRun> {
  const read = async <T>(url: string): Promise<T> => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return (await response.json()) as T;
  };
  const [events, cues] = await Promise.all([
    read<RunEvent[]>(`/recordings/${encodeURIComponent(id)}`),
    voiced ? read<Cues>(`${voicesAt(id)}/cues.json`).catch((error: unknown) => {
      console.error("The voices of this recording could not be read.", error);
      return null;
    }) : null,
  ]);
  return withVoices(events, cues, voicesAt(id));
}
