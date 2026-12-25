"use client";

import type { RunEvent } from "@reachable/run";
import { useEffect, useMemo, useState } from "react";
import { isUiLang, LANG_NAME, translator, UI_LANGS, type UiLang } from "@/lib/i18n/index.ts";
import { callMoment, gateMoment, landingMoment } from "@/lib/run/moments.ts";
import { useReplay, type Replay } from "@/lib/run/use-replay.ts";
import { CallFrame } from "./CallFrame.tsx";
import { GateFrame } from "./GateFrame.tsx";
import css from "./Lab.module.css";
import { LandingFrame } from "./LandingFrame.tsx";
import { useQuery } from "./use-query.ts";

const FRAMES = ["landing", "call", "gate"] as const;
type Frame = (typeof FRAMES)[number];
const SPEEDS = [0.5, 1, 2, 4];

export interface FrameProps {
  replay: Replay;
  still: boolean;
  lang: UiLang;
  setLang(lang: UiLang): void;
}

/** The design gate: `?frame=1|2|3`, `&still=1` to hold each at its best moment, `&at=<seq>` to hold elsewhere. */
export function Lab({ found, widen }: { found: RunEvent[]; widen: RunEvent[] }) {
  const [query, setQuery] = useQuery();
  const frame = FRAMES[Number(query.get("frame") ?? 1) - 1] ?? "landing";
  const still = query.get("still") === "1";
  const asked = query.get("lang");
  const lang = isUiLang(asked) ? asked : "mr";
  const asking = Number(query.get("speed"));
  const speed = asking > 0 && asking <= 8 ? asking : 1;
  const at = Number(query.get("at")) || null;

  const events = frame === "gate" ? widen : found;
  const moment = useMemo(() => {
    const chosen = { landing: landingMoment, call: callMoment, gate: gateMoment }[frame](events);
    const best = at === null ? -1 : events.findIndex((e) => e.seq === at);
    return best === -1 ? chosen : { ...chosen, best };
  }, [frame, events, at]);
  const [restarts, setRestarts] = useState(0);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (["1", "2", "3"].includes(e.key)) setQuery({ frame: e.key });
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [setQuery]);

  return (
    <Stage
      // A frame is its own recording and its own scene.
      key={`${frame}-${still}-${at}-${restarts}`}
      {...{ frame, still, lang, speed, events, moment }}
      setLang={(l) => setQuery({ lang: l })}
      setFrame={(f) => setQuery({ frame: String(FRAMES.indexOf(f) + 1) })}
      setSpeed={(s) => setQuery({ speed: String(s) })}
      restart={() => setRestarts((n) => n + 1)}
    />
  );
}

interface StageProps extends Omit<FrameProps, "replay"> {
  frame: Frame;
  speed: number;
  events: RunEvent[];
  moment: { from: number; best: number };
  setFrame(frame: Frame): void;
  setSpeed(speed: number): void;
  restart(): void;
}

function Stage({ frame, still, lang, setLang, speed, events, moment, setFrame, setSpeed, restart }: StageProps) {
  const replay = useReplay(events, { moment, speed, still, loop: frame !== "gate" });
  const t = useMemo(() => translator(lang), [lang]);
  const View = { landing: LandingFrame, call: CallFrame, gate: GateFrame }[frame];
  return (
    <div className={css.lab} data-still={still || undefined} data-paused={!still && !replay.playing ? "" : undefined}>
      <main className={css.stage}><View {...{ replay, still, lang, setLang }} /></main>
      {!still && (
        <nav className={css.bar} aria-label={t("lab.frames")}>
          <div role="group" aria-label={t("lab.frames")}>
            {FRAMES.map((f, i) => (
              <button key={f} type="button" aria-pressed={f === frame} onClick={() => setFrame(f)}>
                <kbd>{i + 1}</kbd>{t(`lab.${f}`)}
              </button>
            ))}
          </div>
          <div role="group" aria-label={t("lab.speed")}>
            {SPEEDS.map((s) => (
              <button key={s} type="button" aria-pressed={s === speed} onClick={() => setSpeed(s)}>{s}×</button>
            ))}
          </div>
          <div>
            <button type="button" onClick={() => replay.setPlaying(!replay.playing)}>{t(replay.playing ? "lab.pause" : "lab.play")}</button>
            <button type="button" onClick={restart}>{t("lab.restart")}</button>
          </div>
          <div role="group" aria-label={t("lab.language")}>
            {UI_LANGS.map((l) => (
              <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)}>{LANG_NAME[l]}</button>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
