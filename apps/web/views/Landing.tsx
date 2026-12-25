"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { Ticker } from "@/components/Ticker.tsx";
import { MapCredit, TownView } from "@/components/TownView.tsx";
import { messages, townName, translator, UI_LANGS, type UiLang } from "@/lib/i18n/index.ts";
import { MAX_ITEM } from "@/lib/live/api.ts";
import type { Replay } from "@/lib/run/use-replay.ts";
import { useSpeaking } from "@/lib/run/use-speaking.ts";
import css from "./Landing.module.css";
import { landingShot } from "./shots.ts";

interface Props {
  replay: Replay;
  still?: boolean;
  lang: UiLang;
  setLang(lang: UiLang): void;
  /** Scrolled away. */
  asleep?: boolean;
}

/** The question, in front of a recorded search that is really running. */
export function Landing({ replay, still = false, lang, setLang, asleep = false }: Props) {
  const { state, clock } = replay;
  const t = useMemo(() => translator(lang), [lang]);
  const speaking = useSpeaking(state, clock);
  const router = useRouter();
  const [need, setNeed] = useState("");
  const { brief } = state;
  // The recorded buyer's own request, so the example matches what is playing.
  const example = brief && (lang === "en" && brief.item_en
    ? `${brief.item_en}, ${townName(brief.area.name, "en")}`
    : `${brief.item}, ${townName(brief.area.name, "mr")}`);

  // New searches connect later. Until then the request goes where a visitor can hear it asked.
  const ask = (e: FormEvent) => {
    e.preventDefault();
    const item = need.trim();
    router.push(item ? `/try?${new URLSearchParams({ item })}` : "/try");
  };
  return (
    <section data-hero className={css.landing}>
      <TownView state={state} speaking={speaking} frame={landingShot} still={still} asleep={asleep} poster t={t} />
      <div className={css.shade} aria-hidden="true" />
      <header data-over-map className={css.top}>
        <p className={css.brand}>{t("brand")}</p>
        <LangSwitch setLang={setLang} t={t} />
      </header>
      <form data-over-map className={css.ask} onSubmit={ask}>
        <p className={css.line}>{t("ask.line")}</p>
        <h1><label htmlFor="need">{t("ask.question")}</label></h1>
        <div className={css.field}>
          <input
            id="need" type="text" autoComplete="off" enterKeyHint="go" maxLength={MAX_ITEM}
            placeholder={example ?? undefined} value={need} onChange={(e) => setNeed(e.target.value)}
          />
          <button type="submit" aria-label={t("ask.submit")}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12H20M13 5l7 7-7 7" /></svg>
          </button>
        </div>
        <ul className={css.langs}>
          {UI_LANGS.filter((l) => l !== lang).map((l) => <li key={l} lang={l}>{messages[l]["ask.question"]}</li>)}
        </ul>
      </form>
      <section data-over-map className={css.ticker}>
        <Ticker state={state} clock={clock} t={t} />
        <p className={css.recorded}>
          {t("recorded")} {state.started && <Link href={`/replay/${state.started.run}`}>{t("recorded.watch")}</Link>}
        </p>
      </section>
      <a data-over-map href="#how" className={css.more}>{t("how.title")}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2V13M3.5 8.5 8 13l4.5-4.5" /></svg></a>
      <MapCredit className={css.credit} />
    </section>
  );
}
