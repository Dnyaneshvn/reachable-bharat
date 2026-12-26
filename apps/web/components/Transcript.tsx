"use client";

import type { CallState, RunEvent, ToneApplied } from "@reachable/run";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Translate } from "@/lib/i18n/index.ts";
import type { Shown } from "@/lib/app/shown.ts";
import type { Clock } from "@/lib/run/clock.ts";
import { speeches, type Speech } from "@/lib/run/speech.ts";
import type { Voices } from "@/lib/run/voices.ts";
import { isPending, Said } from "./Said.tsx";
import css from "./Transcript.module.css";

const clockTime = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

interface Props {
  events: readonly RunEvent[];
  call: CallState;
  clock: Clock;
  /** Its voices, if it has any. The turn being heard is lit while `sound` is on. */
  voices?: Voices | null | undefined;
  sound?: boolean | undefined;
  /** What the lines are shown in. Without a choice: as they were said, and English under them. */
  shown?: Shown | undefined;
  /** Everything has come that will come: a line without English won't get any. */
  settled?: boolean | undefined;
  t: Translate;
}

export function Transcript({ events, call, clock, voices, sound = false, shown, settled = false, t }: Props) {
  const list = useRef<HTMLOListElement>(null);
  const spoken = useMemo(() => speeches(events, call, voices), [events, call, voices]);
  const heard = useHeard(spoken, clock, sound);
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
        <li key={turn.turn_id} data-speaker={turn.speaker} data-heard={heard === null ? undefined : heard === turn.turn_id ? "now" : "off"} className={css.turn}>
          {call.tones[turn.turn_id] && <ToneChip tone={call.tones[turn.turn_id]!} t={t} />}
          <time>{clockTime((spoken[i]?.from ?? start) - start)}</time>
          <div>
            <span className="sr-only">{t(`speaker.${turn.speaker}`)}: </span>
            {shown === "english" && turn.gloss_en && !isPending(turn) ? <p lang="en" className={css.said}>{turn.gloss_en}</p>
              : <p lang={turn.lang} className={css.said}><Said turn={turn} speech={spoken[i]} clock={clock} heard={sound ? voices?.words.get(turn.turn_id) : undefined} t={t} /></p>}
            {shown ? <English turn={turn} shown={shown} over={settled || i < call.turns.length - 2} t={t} />
              : turn.gloss_en && !isPending(turn) && <p lang="en" className={css.gloss}>{turn.gloss_en}</p>}
            {sound && voices?.turns.get(turn.turn_id)?.voiced === false && <p className={css.unheard}>{t(voices.turns.get(turn.turn_id)!.visitor ? "voice.visitor" : "voice.unheard")}</p>}
          </div>
        </li>
      ))}
      {early.map((tone) => <li key={tone.turn_id} className={css.turn}><ToneChip tone={tone} t={t} /></li>)}
    </ol>
  );
}

/**
 * The English of one line. It comes a second after the words (docs/API.md), so its room is kept from the start and nothing
 * jumps. Some lines never get any, because the translation was doubtful, and that is said.
 */
function English({ turn, shown, over, t }: { turn: CallState["turns"][number]; shown: Shown; over: boolean; t: Translate }) {
  if (shown === "original" || turn.lang.startsWith("en")) return null;
  const ready = !isPending(turn);
  if (!turn.gloss_en && over && ready) return <p className={css.unheard}>{t("shown.none")}</p>;
  if (shown === "english") return null;
  return ready && turn.gloss_en ? <p lang="en" className={css.gloss}>{turn.gloss_en}</p> : <p className={css.gloss} data-room="" aria-hidden="true">{turn.gloss_en ?? turn.text}</p>;
}

/** The turn that can be heard right now, "" between two, null with the sound off. */
function useHeard(spoken: readonly Speech[], clock: Clock, sound: boolean): string | null {
  const [heard, setHeard] = useState("");
  useEffect(() => {
    if (!sound) return;
    const look = () => { const now = clock.now(); setHeard(spoken.findLast((s) => now >= s.from && now < s.to)?.turn_id ?? ""); };
    look();
    const timer = setInterval(look, 80);
    return () => clearInterval(timer);
  }, [spoken, clock, sound]);
  return sound ? heard : null;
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
