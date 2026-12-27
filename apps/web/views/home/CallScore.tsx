"use client";

import type { VerdictSet } from "@reachable/run";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { VerdictRing } from "@/components/Verdict.tsx";
import type { Translate } from "@/lib/i18n/index.ts";
import type { Score } from "@/lib/run/lines.ts";
import { say, type Speaks } from "@/lib/speaks/index.ts";
import { markSeed } from "@/scene/model.ts";
import { Heard } from "./Heard.tsx";
import css from "./CallScore.module.css";

/** What was tested in each language, and how. */
const LANGUAGES = "https://github.com/Dnyaneshvn/reachable-bharat/blob/main/docs/LANGUAGES.md";
import type from "./type.module.css";

const clock = (s: number) => `0:${String(Math.floor(s)).padStart(2, "0")}`;

/** Loudness as bars. Twice: quiet for the whole call, bright up to the playhead. */
function Bars({ loud }: { loud: readonly number[] }) {
  const d = loud.map((v, i) => (v < 0.06 ? "" : `M${i * 4 + 2} ${(20 - v * 18).toFixed(1)}V${(20 + v * 18).toFixed(1)}`)).join("");
  return <>{[css.all, css.done].map((c) => <svg key={c} className={c} viewBox={`0 0 ${loud.length * 4} 40`} preserveAspectRatio="none" aria-hidden="true"><path d={d} /></svg>)}</>;
}

/**
 * One real test call, scored for the four models `apps/agent` uses (settings.py, verdict.py): a line each, on the call's
 * own clock. The playhead goes with the reader's scroll; the slider over the lines takes a mouse, a finger or arrow keys.
 */
export function CallScore({ score, verdict, speaks, t }: { score: Score; verdict: VerdictSet; speaks: Speaks; t: Translate }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const { turns, hungUp, judged, loud } = score;

  useEffect(() => {
    let raf = 0;
    const look = () => {
      raf = 0;
      // Leaving the page, a last frame can come after the element is gone.
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const part = (innerHeight * 0.82 - r.top) / (r.height + innerHeight * 0.12);
      setAt(Math.min(1, Math.max(0, part)) * judged);
    };
    const ask = () => { raf ||= requestAnimationFrame(look); };
    look();
    addEventListener("scroll", ask, { passive: true });
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", ask); };
  }, [judged]);

  const pc = (s: number) => `${((s / judged) * 100).toFixed(2)}%`;
  const over = at >= judged - 0.05;
  const turn = turns.findLast((x) => x.from <= at) ?? turns[0]!;
  const said = say(turn.line, speaks);
  // From the shopkeeper's last word to the agent's first: that is when it is decided what to say.
  const thought = turns.flatMap((x, i) => {
    const next = turns[i + 1];
    return x.line.speaker === "shop" && next?.line.speaker === "agent" ? [{ from: x.to, to: next.from }] : [];
  });
  const block = (from: number, to: number) => <i key={from} data-done={at >= from || undefined} style={{ left: pc(from), width: pc(to - from) }} />;
  const [heard, rest] = t("built.stt").split("{langs}");
  const lanes: { model: string; job: ReactNode; who: string; lane: ReactNode }[] = [
    { model: "Saaras v4", job: <>{heard}<a className={css.langs} href={LANGUAGES}>{t("built.langs")}</a>{rest}</>, who: "hears", lane: <Bars loud={loud.shop} /> },
    { model: "Sarvam 105B", job: t("built.llm"), who: "thinks", lane: thought.map((x) => block(x.from, x.to)) },
    { model: "Bulbul v4 Flash", job: t("built.tts"), who: "speaks", lane: <Bars loud={loud.agent} /> },
    { model: "Sarvam Prism", job: t("built.prism"), who: "judges", lane: block(hungUp, judged) },
  ];
  return (
    <div ref={box} className={css.score} style={{ "--at": pc(at) } as CSSProperties}>
      <dl>
        {lanes.map(({ model, job, who, lane }) => (
          <div key={who} data-who={who}>
            <dt lang="en">{model}</dt>
            <dd>{job}</dd>
            <dd className={css.lane} aria-hidden="true">{lane}</dd>
          </div>
        ))}
      </dl>
      <div className={css.over}>
        <span className={css.head} aria-hidden="true"><b>{clock(at)}</b></span>
        <input
          type="range" min={0} max={judged} step={0.1} value={at} aria-label={t("built.time")}
          aria-valuetext={over ? `${clock(at)}, ${t(`verdict.${verdict.has_item}`)}` : `${clock(at)}, ${t(`speaker.${turn.line.speaker}`)}: ${said.gloss ?? said.text}`}
          onChange={(e) => setAt(Number(e.target.value))}
          onPointerMove={(e) => {
            if (e.pointerType !== "mouse") return;
            const r = e.currentTarget.getBoundingClientRect();
            setAt(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * judged);
          }}
        />
      </div>
      <p className={css.axis} aria-hidden="true">{[0, 10, 20].map((s) => <span key={s} style={{ left: pc(s) }}>{clock(s)}</span>)}<span style={{ left: pc(hungUp) }} data-end="">{t("built.hungup")}</span></p>
      <div className={css.words} data-speaker={over ? undefined : turn.line.speaker}>
        {over ? (
          <div className={css.verdict}>
            <div><VerdictRing seed={markSeed(verdict.run, "shop-1")} live={false} verdict={verdict} /></div>
            <p><b>{Math.round((verdict.p_yes ?? 0) * 100)}%</b>{t("call.sure")}</p>
          </div>
        ) : (
          <>
            <p className={css.speaker}>{t(`speaker.${turn.line.speaker}`)}</p>
            <Heard key={turn.from} text={said.text} lang={said.lang} className={type.quote} under={said.gloss && <p lang="en" className={css.gloss}>{said.gloss}</p>} />
          </>
        )}
      </div>
    </div>
  );
}
