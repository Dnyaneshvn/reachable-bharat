"use client";

import { activeCall, type RunState, type Speaker } from "@reachable/run";
import { useEffect, useState } from "react";
import type { RunClock } from "./clock.ts";
import { speeches } from "./speech.ts";

/** Who is talking right now, or null between turns. */
export function useSpeaking(state: RunState, clock: RunClock): Speaker | null {
  const [speaking, setSpeaking] = useState<Speaker | null>(null);
  useEffect(() => {
    const call = activeCall(state);
    const spoken = call ? speeches(state.events, call) : [];
    const look = () => {
      const t = clock.now();
      const now = spoken.find((s) => t >= s.from && t < s.to);
      // A shopkeeper's partial means they are mid-sentence, even once the words so far are used up.
      const open = call?.turns.at(-1);
      setSpeaking(now?.speaker ?? (open && !open.final ? open.speaker : null));
    };
    look();
    if (!call) return;
    const timer = setInterval(look, 120);
    return () => clearInterval(timer);
  }, [state, clock]);
  return speaking;
}
