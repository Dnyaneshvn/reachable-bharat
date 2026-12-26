"use client";

import type { RunEvent } from "@reachable/run";
import { useEffect, useMemo, useState } from "react";
import { isUiLang, LANG_NAME, translator, UI_LANGS, type UiLang } from "@/lib/i18n/index.ts";
import { callMoment, gateMoment, landingMoment } from "@/lib/run/moments.ts";
import { inLanguage } from "@/lib/speaks/index.ts";
import { useReplay } from "@/lib/run/use-replay.ts";
import { Landing } from "@/views/Landing.tsx";
import { RunStage } from "@/views/RunStage.tsx";
import css from "./Lab.module.css";
import { useQuery } from "./use-query.ts";

const FRAMES = ["landing", "call", "gate"] as const;
type Frame = (typeof FRAMES)[number];
const SPEEDS = [0.5, 1, 2, 4];

/** The design gate: `?frame=1|2|3`, `&still=1` to hold each at its best moment, `&at=<seq>` to hold elsewhere. */
export function Lab({ found, widen }: { found: RunEvent[]; widen: RunEvent[] }) {
  const [query, setQuery] = useQuery();
  const frame = FRAMES[Number(query.get("frame") ?? 1) - 1] ?? "landing";
  const still = query.get("still") === "1";
  const asked = query.get("lang");
  const lang = isUiLang(asked) ? asked : "en";
  const asking = Number(query.get("speed"));
  const speed = asking > 0 && asking <= 8 ? asking : 1;
  const at = Number(query.get("at")) || null;
  // `&fall=1.5` holds the landing's flight there; `&fall` alone plays it.
  const down = query.get("fall");
  const fall = down === null ? false : down === "" || Number(down);

  // The landing shows its run in the language of the page.
  const events = useMemo(() => (frame === "gate" ? widen : frame === "landing" ? inLanguage(found, lang) : found), [frame, found, widen, lang]);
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
      key={`${frame}-${still}-${at}-${down}-${restarts}`}
      {...{ frame, still, fall, lang, speed, events, moment }}
      setLang={(l) => setQuery({ lang: l })}
      setFrame={(f) => setQuery({ frame: String(FRAMES.indexOf(f) + 1) })}
      setSpeed={(s) => setQuery({ speed: String(s) })}
      restart={() => setRestarts((n) => n + 1)}
    />
  );
}

interface StageProps {
  frame: Frame;
  still: boolean;
  fall: boolean | number;
  lang: UiLang;
  setLang(lang: UiLang): void;
  speed: number;
  events: RunEvent[];
  moment: { from: number; best: number };
  setFrame(frame: Frame): void;
  setSpeed(speed: number): void;
  restart(): void;
}

function Stage({ frame, still, fall, lang, setLang, speed, events, moment, setFrame, setSpeed, restart }: StageProps) {
  const replay = useReplay(events, { moment, speed, still, loop: frame !== "gate" });
  const t = useMemo(() => translator(lang), [lang]);
  return (
    <div className={css.lab} data-still={still || undefined} data-paused={!still && !replay.playing ? "" : undefined}>
      <div className={css.stage}>
        {frame === "landing"
          ? <main><Landing {...{ replay, still, fall, lang, setLang }} arrived={fall === false} /></main>
          : <RunStage {...replay} {...{ still, lang, setLang }} wide={frame === "gate"} />}
      </div>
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
          <div role="group" aria-label={t("nav.language")}>
            {UI_LANGS.map((l) => (
              <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)}>{LANG_NAME[l]}</button>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
