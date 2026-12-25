"use client";

import { useMemo, useState } from "react";
import { Ticker } from "@/components/Ticker.tsx";
import { MapCredit, TownView } from "@/components/TownView.tsx";
import { messages, townName, translator, UI_LANGS } from "@/lib/i18n/index.ts";
import { useSpeaking } from "@/lib/run/use-speaking.ts";
import type { FrameProps } from "./Lab.tsx";
import css from "./LandingFrame.module.css";
import { landingShot } from "./shots.ts";

export function LandingFrame({ replay, still, lang, setLang }: FrameProps) {
  const { state, clock } = replay;
  const t = useMemo(() => translator(lang), [lang]);
  const speaking = useSpeaking(state, clock);
  const [asked, setAsked] = useState(false);
  const { brief } = state;
  // The recorded buyer's own request, so the example matches what is playing.
  const example = brief && (lang === "en" && brief.item_en
    ? `${brief.item_en}, ${townName(brief.area.name, "en")}`
    : `${brief.item}, ${townName(brief.area.name, "mr")}`);
  return (
    <div className={css.landing}>
      <TownView state={state} speaking={speaking} frame={landingShot} still={still} t={t} />
      <div className={css.shade} aria-hidden="true" />
      <header className={css.top}>
        <p className={css.brand}>{t("brand")}</p>
        <p className={css.recorded}>{t("recorded")}</p>
      </header>
      <form className={css.ask} onSubmit={(e) => { e.preventDefault(); setAsked(true); }}>
        <p className={css.line}>{t("ask.line")}</p>
        <h1><label htmlFor="need">{t("ask.question")}</label></h1>
        <div className={css.field}>
          <input id="need" type="text" autoComplete="off" enterKeyHint="go" placeholder={example ?? undefined} />
          <button type="submit" aria-label={t("ask.submit")}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12H20M13 5l7 7-7 7" /></svg>
          </button>
        </div>
        <p role="status" className={css.status}>{asked ? t("ask.offline") : ""}</p>
        <ul className={css.langs}>
          {UI_LANGS.filter((l) => l !== lang).map((l) => (
            <li key={l}><button type="button" lang={l} onClick={() => setLang(l)}>{messages[l]["ask.question"]}</button></li>
          ))}
        </ul>
      </form>
      <div className={css.ticker}><Ticker state={state} clock={clock} t={t} /></div>
      <MapCredit className={css.credit} />
    </div>
  );
}
