/** Where each lab frame starts in its recording, and the event it holds on for `?still=1`. */
import type { CallTurn, RunEvent } from "@reachable/run";

export interface Moment {
  /** Events before this index are already applied when the frame opens. */
  from: number;
  /** The last event applied in still mode. */
  best: number;
}

const find = (events: readonly RunEvent[], what: string, test: (e: RunEvent) => boolean, after = 0): number => {
  const at = events.findIndex((e, i) => i >= after && test(e));
  if (at === -1) throw new Error(`This recording has no ${what}`);
  return at;
};

/** Opens as the second call rings: one shop already tried, the next about to answer. Holds on the price. */
export function landingMoment(events: readonly RunEvent[]): Moment {
  const first = find(events, "ended call", (e) => e.type === "call.ended");
  const from = find(events, "second call", (e) => e.type === "call.status" && e.status === "ringing", first);
  const yes = events[find(events, "shop that has it", (e) => e.type === "verdict.set" && e.has_item === "yes")]!;
  const callId = yes.type === "verdict.set" ? yes.call_id : "";
  const said = events.filter(
    (e): e is CallTurn => e.type === "call.turn" && e.call_id === callId && e.speaker === "shop" && e.final,
  );
  return { from, best: events.indexOf(said[1] ?? said[0]!) };
}

/** Opens just before call number `n`, counted from 0, with everything up to it already on the map. */
export function beforeCall(events: readonly RunEvent[], n: number): Moment {
  let from = -1;
  for (let i = 0; i <= n; i++) from = find(events, `call ${i + 1}`, (e) => e.type === "call.started", from + 1);
  return { from, best: from };
}

/** Opens on the call where the shopkeeper can't hear, and holds on its verdict. */
export function callMoment(events: readonly RunEvent[]): Moment {
  const tone = events[find(events, "repair turn", (e) => e.type === "tone.applied" && e.style === "repair")]!;
  const callId = tone.type === "tone.applied" ? tone.call_id : "";
  return {
    from: find(events, "call start", (e) => e.type === "call.started" && e.call_id === callId) + 1,
    best: find(events, "verdict", (e) => e.type === "verdict.set" && e.call_id === callId),
  };
}

/** Opens on the last shop's last words, and holds where the agent stops to ask. */
export function gateMoment(events: readonly RunEvent[]): Moment {
  const best = find(events, "proposal", (e) => e.type === "proposal.raised");
  const from = events.findLastIndex((e, i) => i < best && e.type === "call.turn" && e.speaker === "shop" && e.final);
  return { from, best };
}
