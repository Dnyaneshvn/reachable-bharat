"use client";

import type { CallState, RunEvent, ToneApplied } from "@reachable/run";
import { useLayoutEffect, useMemo, useRef } from "react";
import type { Translate } from "@/lib/i18n/index.ts";
import type { Clock } from "@/lib/run/clock.ts";
import { speeches } from "@/lib/run/speech.ts";
import { isPending, Said } from "./Said.tsx";
import css from "./Transcript.module.css";

const clockTime = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function Transcript({ events, call, clock, t }: { events: readonly RunEvent[]; call: CallState; clock: Clock; t: Translate }) {
  const list = useRef<HTMLOListElement>(null);
  const spoken = useMemo(() => speeches(events, call), [events, call]);
  const start = spoken[0]?.from ?? 0;

  // Keep the newest words in view, unless the reader has scrolled up to check something.
  const last = call.turns.at(-1);
  const follow = useRef(true);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const toEnd = () => { if (follow.current) el.scrollTop = el.scrollHeight; };
    toEnd();
    // The list also shrinks: when the verdict slip arrives, and when fonts load.
    const observer = new ResizeObserver(toEnd);
    observer.observe(el);
    return () => observer.disconnect();
  }, [last]);

  // The tone is chosen before the reply, so its turn may not exist yet.
  const early = Object.values(call.tones).filter((tone) => !call.turns.some((turn) => turn.turn_id === tone.turn_id));
  return (
    <ol
      ref={list}
      onScroll={(e) => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}
      className={css.list} aria-label={t("call.transcript")} tabIndex={0}>
      {call.turns.map((turn, i) => (
        <li key={turn.turn_id} data-speaker={turn.speaker} className={css.turn}>
          {call.tones[turn.turn_id] && <ToneChip tone={call.tones[turn.turn_id]!} t={t} />}
          <time>{clockTime((spoken[i]?.from ?? start) - start)}</time>
          <div>
            <span className="sr-only">{t(`speaker.${turn.speaker}`)}: </span>
            <p lang={turn.lang} className={css.said}><Said turn={turn} speech={spoken[i]} clock={clock} t={t} /></p>
            {turn.gloss_en && !isPending(turn) && <p lang="en" className={css.gloss}>{turn.gloss_en}</p>}
          </div>
        </li>
      ))}
      {early.map((tone) => <li key={tone.turn_id} className={css.turn}><ToneChip tone={tone} t={t} /></li>)}
    </ol>
  );
}

/** Says what the agent noticed and what it is changing. The strokes show the pace: spread out, or close. */
export function ToneChip({ tone, t }: { tone: ToneApplied; t: Translate }) {
  const spread = { repair: [1, 6, 11, 16], brisk: [1, 4, 7, 10], calm_exit: [1, 8, 15], grateful: [1, 5, 11, 15] }[tone.style];
  return (
    <p className={css.tone} title={tone.reason}>
      <svg viewBox="0 0 18 12" aria-hidden="true">{spread.map((x) => <path key={x} d={`M${x} 2V10`} />)}</svg>
      {t(`tone.${tone.style}`)}
    </p>
  );
}
