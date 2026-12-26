"use client";

import { useEffect, useRef } from "react";
import type { Translate } from "@/lib/i18n/index.ts";
import type { Clock } from "@/lib/run/clock.ts";
import type { Levels } from "@/lib/run/levels.ts";
import type { Sound } from "@/lib/run/sound.ts";
import css from "./SoundSwitch.module.css";

/** How far each bar goes with the voice. */
const BARS = [0.35, 0.75, 1, 0.55, 0.85, 0.4];

interface Props {
  sound: Sound;
  clock: Clock;
  levels?: Levels | undefined;
  /** This call's voices didn't load. */
  failed?: boolean;
  onRetry?(): void;
  /** Sound was asked for with this very button, so a demo that stands still can go on. */
  onListen?(): void;
  /** Set once everything has been heard. */
  onAgain?: (() => void) | undefined;
  t: Translate;
}

/** Whether the calls are heard. As long as they are not, it asks to be pressed; after that it is a quiet way to mute. */
export function SoundSwitch({ sound, clock, levels, failed = false, onRetry, onListen, onAgain, t }: Props) {
  const strip = useRef<SVGSVGElement>(null);
  const { on } = sound;
  const heard = on && !failed;
  useEffect(() => {
    const el = strip.current;
    if (!heard || !levels || !el) return;
    let raf = 0;
    const draw = () => {
      const now = clock.now();
      el.style.setProperty("--loud", Math.max(levels.at(now, "agent"), levels.at(now, "shop")).toFixed(2));
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); el.style.removeProperty("--loud"); };
  }, [heard, levels, clock]);

  if (!sound.can) return null;
  const again = heard && onAgain;
  const press = () => {
    if (again) return again();
    if (heard) return sound.mute();
    sound.listen();
    if (failed) onRetry?.();
    onListen?.();
  };
  return (
    // `data-sound`: the first press anywhere turns the sound on, and here it must not then turn it off again.
    <button type="button" data-sound={heard ? "on" : "off"} className={css.switch} onClick={press}>
      <svg ref={strip} viewBox="0 0 40 24" aria-hidden="true">
        {BARS.map((tall, i) => <path key={i} d={`M${3.75 + i * 6.5} 1v22`} style={{ "--tall": tall } as React.CSSProperties} />)}
      </svg>
      {t(again ? "app.listen.again" : heard ? "voice.off" : failed || sound.stuck ? "voice.tap" : "voice.on")}
    </button>
  );
}
