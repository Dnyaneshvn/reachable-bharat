"use client";

import type { CallState, RunEvent } from "@reachable/run";
import { useEffect, useMemo, useRef } from "react";
import type { Translate } from "@/lib/i18n/index.ts";
import type { Clock } from "@/lib/run/clock.ts";
import { levelsFromSpeech, type Levels } from "@/lib/run/levels.ts";
import { speeches } from "@/lib/run/speech.ts";
import type { Voices } from "@/lib/run/voices.ts";
import { color } from "@/lib/tokens.ts";
import css from "./Waveforms.module.css";

const BAR = 2;
const GAP = 2;
/** The strip shows at least this much of a call, so bars don't rescale while a short call runs. */
const WINDOW_MS = 40_000;

/** The whole call as two strips on one time axis: the agent above, the shopkeeper below. */
export function Waveforms({ events, call, clock, playing, levels, voices, t }: { events: readonly RunEvent[]; call: CallState; clock: Clock; playing: boolean; levels?: Levels | undefined; voices?: Voices | null | undefined; t: Translate }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const spoken = useMemo(() => speeches(events, call, voices), [events, call, voices]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    let raf = 0;
    const start = (spoken[0]?.from ?? clock.now()) - 400;
    const source = levels ?? levelsFromSpeech(spoken);
    const ended = call.ended ? Date.parse(call.ended.at) : null;

    const draw = () => {
      const { clientWidth: w, clientHeight: h } = el;
      const scale = Math.min(devicePixelRatio, 2);
      if (el.width !== Math.round(w * scale) || el.height !== Math.round(h * scale)) {
        el.width = Math.round(w * scale);
        el.height = Math.round(h * scale);
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const now = ended ?? clock.now();
      const window = ended ? ended - start : Math.max(WINDOW_MS, (now - start) * 1.12);
      const bars = Math.floor(w / (BAR + GAP));
      const lane = h / 2;
      for (let i = 0; i < bars; i++) {
        const at = start + ((i + 0.5) / bars) * window;
        // Sample a few points per bar so quick syllables don't fall between two bars.
        const step = window / bars / 3;
        for (const who of ["agent", "shop"] as const) {
          const mine = at > now ? 0 : Math.max(source.at(at - step, who), source.at(at, who), source.at(at + step, who));
          const tall = Math.max(BAR, mine * (lane - 10));
          const mid = who === "agent" ? lane / 2 : lane * 1.5;
          ctx.fillStyle = at > now ? color["ink-700"] : mine > 0.04 ? (who === "agent" ? color["ink-1"] : color.sodium) : color["ink-400"];
          ctx.fillRect(i * (BAR + GAP), mid - tall / 2, BAR, tall);
        }
      }
      for (const turnId of Object.keys(call.tones)) {
        const turn = spoken.find((s) => s.turn_id === turnId);
        if (!turn) continue;
        const [x0, x1] = [turn.from, Math.min(turn.to, now)].map((v) => ((v - start) / window) * w) as [number, number];
        ctx.fillStyle = color.sodium;
        ctx.fillRect(x0, 0, Math.max(2, x1 - x0), 1.5);
      }
      if (!ended) {
        ctx.fillStyle = color.sodium;
        ctx.fillRect(((now - start) / window) * w, 0, 1, h);
      }
    };
    const loop = () => {
      draw();
      if (!ended && playing) raf = requestAnimationFrame(loop);
    };
    loop();
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [call, clock, spoken, playing, levels]);

  return (
    <div className={css.waves}>
      <span className={css.agent}>{t("speaker.agent")}</span>
      <span className={css.shop}>{t("speaker.shop")}</span>
      <canvas ref={canvas} aria-hidden="true" />
    </div>
  );
}
