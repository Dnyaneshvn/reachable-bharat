import type { Speaker } from "@reachable/run";
import { levelAt, type Speech } from "./speech.ts";

/** How loud each side is, over the run's time. */
export interface Levels {
  /** 0 to 1. */
  at(t: number, who: Speaker): number;
}

/** For recordings, which carry no audio: the rhythm of the words. */
export const levelsFromSpeech = (spoken: readonly Speech[]): Levels => ({
  at: (t, who) => {
    const said = spoken.find((s) => t >= s.from && t < s.to);
    return said?.speaker === who ? levelAt(said, t) : 0;
  },
});

/** For live calls: what the microphone and the agent's audio track actually measured. */
export class LevelTape implements Levels {
  #times: number[] = [];
  #levels: Record<Speaker, number[]> = { agent: [], shop: [] };

  add(t: number, agent: number, shop: number) {
    // The clock can step back a little when it is corrected; the tape only moves forward.
    if (t <= (this.#times.at(-1) ?? -Infinity)) return;
    this.#times.push(t);
    this.#levels.agent.push(agent);
    this.#levels.shop.push(shop);
  }

  at(t: number, who: Speaker): number {
    let lo = 0;
    let hi = this.#times.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.#times[mid]! <= t) lo = mid + 1;
      else hi = mid;
    }
    const i = lo - 1;
    // More than a few samples old means nothing was measured then.
    return i >= 0 && t - this.#times[i]! < 200 ? this.#levels[who][i]! : 0;
  }
}

/** RMS to a bar height, 0 to 1. Speech spans -50 to -10 dBFS; room noise below that draws nothing. */
export const loudness = (rms: number) =>
  rms <= 0 ? 0 : Math.min(1, Math.max(0, (20 * Math.log10(rms) + 50) / 40));
