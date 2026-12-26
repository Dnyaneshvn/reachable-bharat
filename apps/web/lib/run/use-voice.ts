"use client";

import { activeCall, type RunState } from "@reachable/run";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { RunClock } from "./clock.ts";
import type { Levels } from "./levels.ts";
import { Deck, loadTake, type Take } from "./sound.ts";
import type { Voices } from "./voices.ts";

const LOOK_MS = 40;
/** Start this much ahead, so the first syllable isn't lost to a late timer. */
const AHEAD_MS = 120;
/** Further apart than this and lips and words no longer belong together. */
const APART_MS = 90;

export interface Voice {
  /** The call has been picked up and its sound isn't here yet. The run waits. */
  held: boolean;
  /** What the file measures. Flat until it is here. Undefined with the sound off. */
  levels: Levels | undefined;
  failed: boolean;
  /** Fetch it again. */
  retry(): void;
}

const FLAT: Levels = { at: () => 0 };

/** Plays the call that is on, in step with the run's clock. `soon`: it may be asked for any moment, so have it here. */
export function useVoice({ voices, on, soon, state, clock, playing }: { voices: Voices | null; on: boolean; soon: boolean; state: RunState; clock: RunClock; playing: boolean }): Voice {
  const latest = activeCall(state) ?? state.calls.at(-1);
  const call = ((on || soon) && latest && voices?.calls.get(latest.call_id)) || null;
  // Known from the first ring, so the file is usually here before anybody speaks.
  const urls = call && call.urls.length > 0 ? call.urls : null;
  const [got, setGot] = useState<{ urls: string[]; take: Take | null } | null>(null);
  const here = got && got.urls === urls ? got : null;
  const take = here?.take ?? null;
  const [tries, setTries] = useState(0);
  const retry = useCallback(() => setTries((n) => n + 1), []);

  useEffect(() => {
    if (!urls) return;
    let gone = false;
    loadTake(urls).then(
      (take) => { if (!gone) setGot({ urls, take }); },
      (error: unknown) => {
        console.error("A call's voices could not be loaded; its words go on.", error);
        if (!gone) setGot({ urls, take: null });
      },
    );
    return () => { gone = true; };
    // What failed to load while it wasn't needed is tried again once it is.
  }, [urls, on, tries]);

  useEffect(() => {
    if (!on || !call || !take || !playing) return;
    const deck = new Deck(take);
    const look = () => {
      const now = clock.free();
      const span = call.turns.find((s) => s.to > now);
      // At 1× the file plays through. Faster, only the voices do, and the pauses between them go by.
      const aloud = now >= call.from && now < call.to && clock.speed === 1;
      const at = deck.at;
      if (aloud) {
        if (at === null || Math.abs(at - (now - call.from)) > APART_MS) deck.play(now - call.from);
        return;
      }
      const soon = span?.voiced ? clock.until(Math.max(span.from, call.from)) : Infinity;
      if (soon < AHEAD_MS) {
        if (at === null) deck.play(Math.max(0, span!.from - call.from), soon);
      } else if (at !== null) deck.stop();
    };
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => {
      clearInterval(timer);
      deck.stop();
    };
  }, [on, call, take, playing, clock]);

  const levels = useMemo((): Levels | undefined => {
    if (!on || !call) return undefined;
    if (!take) return FLAT;
    return {
      at(t, who) {
        const span = call.turns.findLast((s) => t >= s.from && t < s.to);
        return span?.speaker === who ? take.loud(t - call.from) : 0;
      },
    };
  }, [on, call, take]);

  return { held: Boolean(on && urls && !here && latest?.status === "connected" && !latest.ended), levels, failed: Boolean(on && here && !here.take), retry };
}
