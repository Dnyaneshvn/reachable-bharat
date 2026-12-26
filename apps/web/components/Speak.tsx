"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import type { Translate } from "@/lib/i18n/index.ts";
import { LISTEN_MS, useDictation } from "@/lib/live/use-dictation.ts";
import css from "./Speak.module.css";

/** Held for longer than this, letting go ends it. A tap starts it, and the next one ends it. */
const HELD_MS = 350;

/** The microphone of a request field, and what to say under the field while it is used. */
export function useSpeak(onText: (text: string) => void, t: Translate) {
  const button = useRef<HTMLButtonElement>(null);
  const speech = useDictation(onText, (level) => button.current?.style.setProperty("--level", level.toFixed(3)));
  const { phase, problem, cancel } = speech;
  const on = phase === "opening" || phase === "listening";
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") cancel(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [on, cancel]);
  const note = problem ? t(`speak.${problem}`) : phase === "idle" ? null : t(`speak.${phase}`);
  return { ...speech, button, on, busy: on || phase === "reading", note };
}
export type Speak = ReturnType<typeof useSpeak>;

/** A drawn microphone. It fills with the voice it hears. */
export function Mic({ speak, disabled = false, t }: { speak: Speak; disabled?: boolean; t: Translate }) {
  const { phase, on, start, stop, button } = speak;
  const pressed = useRef(0);
  return (
    <button
      ref={button} type="button" className={css.mark} data-on={on || undefined} data-reading={phase === "reading" || undefined}
      disabled={disabled || phase === "reading"} aria-pressed={on} aria-label={t(on ? "speak.stop" : "speak.start")}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        pressed.current = on ? 0 : performance.now();
        if (on) stop();
        else void start();
      }}
      onPointerUp={() => { if (phase === "listening" && pressed.current && performance.now() - pressed.current > HELD_MS) stop(); }}
      onContextMenu={(e) => e.preventDefault()}
      // From the keyboard there is a click and no pointer.
      onClick={(e) => { if (e.detail === 0) { if (on) stop(); else void start(); } }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path className={css.voice} d="M12 13V5.5" />
        <path d="M8.5 6.5a3.5 3.5 0 0 1 7 0v5a3.5 3.5 0 0 1-7 0zM5 11.5a7 7 0 0 0 14 0M12 18.5V22M8.5 22h7" />
      </svg>
    </button>
  );
}

/** How much of the 15 seconds is gone, along the field's own line. */
export function TimeLine({ speak }: { speak: Speak }) {
  return speak.phase === "listening" ? <i className={css.time} style={{ "--listen": `${LISTEN_MS}ms` } as CSSProperties} aria-hidden="true" /> : null;
}
