"use client";

import { activeCall, type RunState, type Speaker } from "@reachable/run";
import { useEffect, useMemo, useState } from "react";
import type { Clock } from "./clock.ts";
import type { Levels } from "./levels.ts";
import { speeches } from "./speech.ts";
import type { Voices } from "./voices.ts";

/** Who is talking right now, or null between turns. */
export function useSpeaking(state: RunState, clock: Clock, voices?: Voices | null): Speaker | null {
  const [speaking, setSpeaking] = useState<Speaker | null>(null);
  useEffect(() => {
    const call = activeCall(state);
    const spoken = call ? speeches(state.events, call, voices) : [];
    const look = () => {
      const t = clock.now();
      const now = spoken.find((s) => t >= s.from && t < s.to);
      // A shopkeeper's partial means they are mid-sentence, even once the words so far are used up.
      const open = call?.turns.at(-1);
      // In a real recording two can overlap: whoever began last. Voices know it even before the turn has begun on the page.
      const voice = call && voices?.calls.get(call.call_id)?.turns.findLast((s) => t >= s.from && t < s.to);
      setSpeaking(voice?.speaker ?? now?.speaker ?? (open && !open.final ? open.speaker : null));
    };
    look();
    if (!call) return;
    const timer = setInterval(look, 120);
    return () => clearInterval(timer);
  }, [state, clock, voices]);
  return speaking;
}

/** How loud whoever is talking is, for the map to read every frame. Null where nothing is measured. */
export function useLoud(levels: Levels | undefined, clock: Clock, speaking: Speaker | null): (() => number) | null {
  return useMemo(() => (levels && speaking ? () => levels.at(clock.now(), speaking) : null), [levels, clock, speaking]);
}
