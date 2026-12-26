"use client";

import { useEffect, useMemo, useState } from "react";
import type { Clock } from "@/lib/run/clock.ts";
import type { Speech } from "@/lib/run/speech.ts";

const LOOK_MS = 50;

/**
 * A turn's words, each lighting up as it is spoken. The agent's sentence is known before it is said; the shopkeeper's
 * arrives once it has been, so those words are simply there. `follow`: they are being heard from a recording, so light them too.
 */
export function Words({ text, speech, clock, follow = false, className }: { text: string; speech?: Speech | undefined; clock: Clock; follow?: boolean; className?: string | undefined }) {
  const timed = speech && (speech.speaker === "agent" || follow) ? speech : null;
  const [from, to] = [timed?.from ?? 0, timed?.to ?? 0];
  const words = useMemo(() => {
    let chars = 0;
    return text.split(/(\s+)/).map((word) => {
      const at = from + (chars / text.length) * (to - from);
      chars += word.length;
      return { word, at };
    });
  }, [text, from, to]);
  // By the clock and not by a delay: it can stop, change pace or jump, and the voice goes with it.
  const [now, setNow] = useState(() => clock.now());
  useEffect(() => {
    if (!timed) return;
    let timer: ReturnType<typeof setInterval>;
    const look = () => {
      const t = clock.now();
      // Only when another word is due, so that a sentence isn't drawn again twenty times a second.
      setNow((was) => words.findLast((w) => w.at <= t)?.at ?? Math.min(was, from - 1));
      if (t >= to) clearInterval(timer);
    };
    timer = setInterval(look, LOOK_MS);
    look();
    return () => clearInterval(timer);
    // `timed` is a new object at every event of the call; its times are what counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock, words, from, to, Boolean(timed)]);

  if (!timed) return <span className={className}>{text}</span>;
  return (
    <span className={className}>
      {words.map(({ word, at }, i) => (/^\s*$/.test(word) ? word : <span key={i} data-word={at <= now ? "said" : ""}>{word}</span>))}
    </span>
  );
}
