"use client";

import type { RunEvent } from "@reachable/run";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { LinkButton } from "@/components/Button.tsx";
import { Scrubber } from "@/components/Scrubber.tsx";
import { SoundSwitch } from "@/components/SoundSwitch.tsx";
import { translator } from "@/lib/i18n/index.ts";
import { townOf } from "@/lib/map/towns.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { isSynthetic } from "@/lib/run/flags.ts";
import { outcomeTitle } from "@/lib/run/outcome.ts";
import { phase } from "@/lib/run/phase.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import { useSound } from "@/lib/run/sound.ts";
import { useReplay } from "@/lib/run/use-replay.ts";
import { voicesAt, withVoices, type Cues } from "@/lib/run/voices.ts";
import css from "./ReplayView.module.css";
import { RunStage } from "./RunStage.tsx";

const SPEEDS = [1, 2, 4];

/** A recorded run from start to finish. `?at=<seq>` opens it paused right after that event. */
export function ReplayView({ recorded: raw, cues, others }: { recorded: RunEvent[]; cues: Cues | null; others: RecordingInfo[] }) {
  const [lang, setLang] = useLang();
  const t = useMemo(() => translator(lang), [lang]);
  const [speed, setSpeed] = useState(2);
  const { events, voices } = useMemo(() => withVoices(raw, cues, voicesAt(cues?.run ?? "")), [raw, cues]);
  const sound = useSound(voices !== null);
  const { on } = sound;
  // It opens on the brief, which every run states before it does anything.
  const moment = useMemo(() => {
    const from = events.findIndex((e) => e.type === "brief.set") + 1;
    return { from, best: from };
  }, [events]);
  const replay = useReplay(events, { moment, speed, still: false, voices, sound: on, soon: sound.wanted });
  const { state, clock, playing, setPlaying, seek, answer, recorded } = replay;
  const waiting = phase(state) === "gate";

  useEffect(() => {
    const at = Number(new URLSearchParams(location.search).get("at"));
    const event = at ? events.find((e) => e.seq === at) : undefined;
    if (!event) return;
    setPlaying(false);
    seek(Date.parse(event.at));
    // Only on arrival. After that the page is the viewer's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events]);

  const search = others.find((o) => o.id === "phaltan-net-found");
  const more = (
    <nav className={css.more} aria-label={t("replay.more")}>
      <LinkButton href="/try" look="main">{t("replay.try")}</LinkButton>
      <p>{t("replay.more")}</p>
      <ul>
        {others.filter((o) => !o.test).map((o) => (
          <li key={o.id}><Link href={`/replay/${o.id}`}>{lang === "en" ? o.item_en ?? o.item : o.item}</Link></li>
        ))}
      </ul>
      {others.some((o) => o.test) && (
        <>
          <p>{t("synthetic.group")}</p>
          <ul>
            {others.map((o) => o.test && <li key={o.id}><Link href={`/replay/${o.id}`}>{outcomeTitle(o.test, t)}</Link></li>)}
          </ul>
        </>
      )}
    </nav>
  );

  return (
    <div data-paused={playing || state.ended || waiting ? undefined : ""}>
      <RunStage
        {...{ state, clock, playing, lang, setLang, answer, recorded, voices }}
        levels={replay.levels} sound={on} soundless={replay.soundless}
        wide={events.some((e) => e.type === "proposal.raised")} start={townOf(events)}
        notice={isSynthetic(state.started) ? t("synthetic.label") : undefined}
        after={more}
        // A recorded single call has no summary; its card is the end of it.
        callActions={state.ended && (
          <>
            <LinkButton href="/try" look="main">{t("replay.try")}</LinkButton>
            {search && <LinkButton href={`/replay/${search.id}`}>{t("try.watch")}</LinkButton>}
          </>
        )}
      >
        <div className={css.player}>
          <button type="button" className={css.play} disabled={waiting} onClick={() => setPlaying(!playing)} aria-label={t(playing ? "lab.pause" : "lab.play")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{playing ? <path d="M7 5h3v14H7zM14 5h3v14h-3z" /> : <path d="M7 4l13 8-13 8z" />}</svg>
          </button>
          <Scrubber events={events} replay={replay} t={t} />
          {voices && <SoundSwitch {...{ sound, clock, t }} levels={replay.levels} failed={replay.soundless} onRetry={replay.retry} onListen={() => { if (!playing && !waiting && !state.ended) setPlaying(true); }} />}
          <div role="group" aria-label={t("lab.speed")} className={css.speeds}>
            {SPEEDS.map((s) => <button key={s} type="button" aria-pressed={s === speed} onClick={() => setSpeed(s)}>{s}×</button>)}
          </div>
        </div>
      </RunStage>
    </div>
  );
}
