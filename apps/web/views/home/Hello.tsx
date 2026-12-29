"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/Button.tsx";
import { Voice } from "@/components/Voice.tsx";
import { isUiLang, type Translate, type UiLang } from "@/lib/i18n/index.ts";
import type { Line } from "@/lib/run/lines.ts";
import { CALL_LANGUAGES } from "@/lib/speaks/call-languages.ts";
import { inSpeech, say, SPOKEN, type Speaks } from "@/lib/speaks/index.ts";
import { PLACES, WHEEL } from "@/lib/speaks/where.ts";
import type { SpeechMap } from "@/scene/speech-map.ts";
import css from "./Hello.module.css";
import { Heard } from "./Heard.tsx";
import type from "./type.module.css";
import { useArrival } from "./use-story.ts";

const nameOf = (l: Speaks, t: Translate) => SPOKEN[l][t.lang === "en" ? 0 : 1];
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function CallLanguages({ t }: { t: Translate }) {
  const arrival = useArrival<HTMLParagraphElement>();
  const names = new Intl.DisplayNames(t.lang, { type: "language" });
  const languages = CALL_LANGUAGES.map(([code, native, english]) => t.lang === "en" ? english : names.of(code === "od" ? "or" : code) ?? native);
  return (
    <p ref={arrival} className={css.languages}>
      <strong>{t("hello.languages", { n: CALL_LANGUAGES.length })}</strong>{" "}
      <span>{new Intl.ListFormat(t.lang).format(languages)}</span>
    </p>
  );
}

interface Props {
  /** The flight on the first screen is over, or there is none. */
  landed: boolean;
  opening: Line;
  /** Null until the reader answers. */
  picked: Speaks | null;
  setSpeaks(to: Speaks): void;
  setLang(lang: UiLang): void;
  t: Translate;
}

/**
 * Under the first screen the call stops and rings until somebody says which hello the shopkeeper says. The screen holds
 * while the greetings turn with the reader's scroll, down and up again; the button answers in the one that is level with
 * the line. Turning chooses nothing, but going past the end of it takes the last one, so nothing further down has to ask. After an answer the wheel still turns, and any other greeting can be answered.
 */
export function Hello({ landed, opening, picked, setSpeaks, setLang, t }: Props) {
  const box = useRef<HTMLElement>(null);
  const wheel = useRef<HTMLDivElement>(null);
  const land = useRef<HTMLCanvasElement>(null);
  const map = useRef<SpeechMap | null>(null);
  const turned = useRef(0);
  const [drawn, setDrawn] = useState(false);
  const [front, setFront] = useState(0);
  // The greeting the page is on its way to. Those it passes don't ask for an answer.
  const [aim, setAim] = useState<number | null>(null);
  const level = WHEEL[front]!;
  const connected = picked !== null && (level === picked || aim !== null);

  // The map behind it. The first screen's flight has the machine to itself: this waits until it is down and there is time.
  useEffect(() => {
    if (!landed) return;
    let gone = false;
    const canvas = land.current!;
    const load = () => {
      import("@/scene/speech-map.ts").then(({ SpeechMap }) => (gone ? null : SpeechMap.over(canvas, WHEEL, calm()))).then((made) => {
        if (gone) return made?.dispose();
        map.current = made;
        made?.turn(turned.current);
        setDrawn(made !== null);
      }).catch((e) => console.warn("The map behind the greetings didn't load.", e));
    };
    // Safari has no idle callback.
    const idle = "requestIdleCallback" in window;
    const wait = idle ? requestIdleCallback(load, { timeout: 2500 }) : setTimeout(load, 600);
    return () => {
      gone = true;
      if (idle) cancelIdleCallback(wait as number);
      else clearTimeout(wait);
      map.current?.dispose();
      map.current = null;
    };
  }, [landed]);
  useEffect(() => { map.current?.mood({ ringing: picked === null, mine: picked, connected }); }, [picked, connected, drawn]);

  // The wheel follows the scroll on a spring.
  useEffect(() => {
    if (calm()) return;
    let raf = 0;
    let last = 0;
    let at = -1;
    let shown = -1;
    const goal = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return 0;
      const part = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
      // It rests on each greeting for a while before it goes to the next.
      const raw = part * (WHEEL.length - 1);
      const whole = Math.round(raw);
      return whole + Math.sign(raw - whole) * (Math.abs(raw - whole) * 2) ** 3 / 2;
    };
    const show = () => {
      wheel.current?.style.setProperty("--turn", at.toFixed(3));
      turned.current = at;
      map.current?.turn(at);
      const now = Math.min(WHEEL.length - 1, Math.max(0, Math.round(at)));
      if (now !== shown) setFront((shown = now));
    };
    const tick = (now: number) => {
      // A frame's time can be a little before the moment it was asked for.
      const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
      last = now;
      const to = goal();
      at = Math.abs(to - at) < 0.002 ? to : to + (at - to) * Math.exp(-dt * 13);
      show();
      raf = at === to ? 0 : requestAnimationFrame(tick);
    };
    const wake = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    at = goal();
    show();
    addEventListener("scroll", wake, { passive: true });
    addEventListener("resize", wake);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("scroll", wake);
      removeEventListener("resize", wake);
    };
  }, []);
  // Without the wheel the greetings are a list, and the one in front is the one picked, wherever it was picked.
  useEffect(() => {
    if (!calm()) return;
    const i = WHEEL.indexOf(picked ?? "en");
    if (picked) setFront(i);
    turned.current = i;
    map.current?.turn(i);
  }, [picked]);
  useEffect(() => {
    if (aim === null) return;
    const there = setTimeout(() => setAim(null), front === aim ? 0 : 1200);
    return () => clearTimeout(there);
  }, [aim, front]);

  // Past the last greeting without an answer: it is answered in that one. Also for a page that opens further down.
  useEffect(() => {
    if (picked) return;
    const look = () => {
      const r = box.current?.getBoundingClientRect();
      if (r && (calm() ? r.bottom < innerHeight * 0.6 : -r.top >= 0.97 * (r.height - innerHeight))) setSpeaks(WHEEL.at(-1)!);
    };
    const soon = requestAnimationFrame(look);
    addEventListener("scroll", look, { passive: true });
    return () => {
      cancelAnimationFrame(soon);
      removeEventListener("scroll", look);
    };
  }, [picked, setSpeaks]);

  /** Scrolls to where this greeting is level with the line. */
  const turnTo = (i: number) => {
    const r = box.current!.getBoundingClientRect();
    if (!calm()) scrollTo({ top: scrollY + r.top + (i / (WHEEL.length - 1)) * (r.height - innerHeight), behavior: "smooth" });
  };
  const pick = (l: Speaks) => {
    const i = WHEEL.indexOf(l);
    if (!calm()) setAim(i);
    setSpeaks(l);
    turnTo(i);
  };
  const said = say(opening, picked ?? "en");

  return (
    <section ref={box} data-way="hello" className={css.hello} aria-labelledby="hello">
      <div className={css.stage} data-answered={connected || undefined} data-quiet={picked !== null || undefined}>
        <canvas ref={land} className={css.land} data-drawn={drawn || undefined} aria-hidden="true" />
        <header>
          <h2 id="hello" className={css.title}>{t("hello.title")}</h2>
          <p className={type.read}>{t("hello.text")}</p>
        </header>
        <div ref={wheel} role="radiogroup" aria-labelledby="hello" className={css.wheel}>
          {WHEEL.map((l, i) => (
            <label key={l} className={css.word} data-level={i === front || undefined} style={{ "--i": i } as CSSProperties}>
              <input type="radio" name="hello" value={l} checked={l === picked} onChange={() => pick(l)} onFocus={(e) => { if (e.target.matches(":focus-visible")) turnTo(i); }} />
              <span lang={l}>{inSpeech("Hello", l)}</span>
              <small>{l === "en" ? t("hello.only") : nameOf(l, t)}</small>
            </label>
          ))}
        </div>
        {/* From the call's thread to the greeting that is level with it. */}
        <i className={css.wire} aria-hidden="true" />
        <div className={css.node} aria-hidden="true"><i /><i /><i /></div>
        <p className={css.place} aria-hidden="true"><span key={level}>{PLACES[level].name?.[t.lang]}</span></p>
        <div className={css.answer}>
          {connected ? (
            <div role="status" key={picked}>
              <p className={css.kicker}>{t("hello.first")}</p>
              <Voice text={said.text} speaker="agent" />
              <Heard text={said.text} lang={said.lang} className={`${type.quote} ${css.line}`} under={said.gloss && <p lang="en" className={css.gloss}>{said.gloss}</p>} />
              {picked !== "mr" && picked !== "en" && <p className={css.source}>{t("hello.source")}</p>}
              {isUiLang(picked) && picked !== t.lang && <div className={css.then}><Button look="plain" onClick={() => setLang(picked)}>{t("hello.page", { language: nameOf(picked, t) })}</Button></div>}
            </div>
          ) : (
            <>
              <p className={css.kicker}>{picked ? t("hello.now", { language: nameOf(picked, t) }) : <b>{t("hello.waiting")}</b>}</p>
              <div className={css.press}>
                <button type="button" className={css.go} onClick={() => pick(level)}>
                  <span key={level}>{t("hello.answer", { language: nameOf(level, t) })}</span>
                  {!picked && <i className={css.tap} aria-hidden="true" />}
                </button>
                {/* Shows what to do: a pointer comes and presses. On a touch screen it is a fingertip. */}
                {!picked && <span className={css.hand} aria-hidden="true"><svg viewBox="0 0 24 27"><path d="M4 2v19l5-4.4 3.3 7.3 3.4-1.5-3.3-7.1 6.8-.5z" /></svg></span>}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
