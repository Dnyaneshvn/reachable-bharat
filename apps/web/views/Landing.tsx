"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Growing } from "@/components/Growing.tsx";
import { Logo } from "@/components/Logo.tsx";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { ConsentCard } from "@/components/ConsentCard.tsx";
import { LinkButton } from "@/components/Button.tsx";
import { Mic, TimeLine, useSpeak } from "@/components/Speak.tsx";
import { SoundSwitch } from "@/components/SoundSwitch.tsx";
import { Ticker } from "@/components/Ticker.tsx";
import { MapCredit, TownView } from "@/components/TownView.tsx";
import { VerdictSlip } from "@/components/Verdict.tsx";
import { VoiceNote } from "@/components/VoiceNote.tsx";
import { runLang, townName, translator, type UiLang } from "@/lib/i18n/index.ts";
import { HAS_API, MAX_ITEM } from "@/lib/live/api.ts";
import { townAt } from "@/lib/map/towns.ts";
import { phase } from "@/lib/run/phase.ts";
import type { Sound } from "@/lib/run/sound.ts";
import type { Replay } from "@/lib/run/use-replay.ts";
import { useLoud, useSpeaking } from "@/lib/run/use-speaking.ts";
import type { Voices } from "@/lib/run/voices.ts";
import { markSeed } from "@/scene/model.ts";
import css from "./Landing.module.css";
import { heroShot } from "./shots.ts";

interface Props {
  replay: Replay;
  voices?: Voices | null;
  /** Goes with `voices`. */
  sound?: Sound;
  /** The visitor is talking to the page, or has stopped. */
  onSpeaking?(speaking: boolean): void;
  still?: boolean;
  lang: UiLang;
  setLang(lang: UiLang): void;
  /** Scrolled away. */
  asleep?: boolean;
  /** Start from orbit (`TownView`). Until the camera is down only the question is there. */
  fall?: boolean | number;
  arrived?: boolean;
  onArrive?(): void;
  /** The visitor asked for something, typed or `spoken`. Without this it is searched for live, in /app. */
  onAsk?(text: string, spoken: boolean): void;
  /** What was done with it. */
  note?: string | null;
  /** The camera is where the search goes on to, Katraj or the next town, or on its way. */
  visit?: boolean;
  wide?: boolean;
}

/** The question, in front of a recorded search that is really running. */
export function Landing({ replay, voices = null, sound, onSpeaking, still = false, lang, setLang, asleep = false, fall = false, arrived = true, onArrive, onAsk, note, visit = false, wide = false }: Props) {
  const { state, clock, levels, soundless } = replay;
  const t = useMemo(() => translator(lang), [lang]);
  const speaking = useSpeaking(state, clock, voices);
  const loud = useLoud(levels, clock, speaking);
  const router = useRouter();
  const [need, setNeed] = useState("");
  /** Spoken, and not cleared since. */
  const [spoken, setSpoken] = useState(false);
  const speak = useSpeak((text) => { setNeed(text.slice(0, MAX_ITEM)); setSpoken(true); }, t);
  const { on: listening } = speak;
  useEffect(() => onSpeaking?.(listening), [listening, onSpeaking]);
  const { brief } = state;
  // The recorded buyer's own request, so the example matches what is playing.
  const example = brief && (lang === "en" && brief.item_en
    ? `${brief.item_en}, ${townName(brief.area.name, "en")}`
    : `${brief.item}, ${townName(brief.area.name, "mr")}`);

  const live = need.trim() ? `/app?${new URLSearchParams({ item: need.trim(), ...(spoken && { source: "voice" }) })}` : "/app";
  const ask = (e: FormEvent) => {
    e.preventDefault();
    if (speak.busy) return;
    const item = need.trim();
    if (item && onAsk) return onAsk(item, spoken);
    router.push(live);
  };
  const frame = useMemo(() => heroShot(visit, wide), [visit, wide]);
  const now = phase(state);
  const to = townName(state.proposals.at(-1)?.to_area?.name ?? "", lang);
  const call = state.calls.at(-1);
  const lead = state.leads.find((l) => l.lead_id === call?.lead_id);
  const verdict = lead && state.verdicts[lead.lead_id];
  const found = verdict?.has_item === "yes" && verdict.call_id === call?.call_id && verdict;
  const start = (state.started && townAt(state.started.origin)) || undefined;
  return (
    <section data-hero data-phase={now} className={css.landing}>
      <TownView state={state} speaking={speaking} loud={loud} frame={frame} held={now === "gate" || now === "stopped"} still={still} asleep={asleep} wide={wide} hero fall={fall} {...(start && { start })} {...(onArrive && { onArrive })} t={t} />
      <div className={css.shade} aria-hidden="true" />
      <div className={css.lintel} data-wait={arrived ? undefined : ""} aria-hidden="true" />
      <header data-over-map className={css.top}>
        <p className={css.brand}><Logo name={t("brand")} /></p>
        {/* All in one language here. The way to another is right below, and in the footer. */}
        {lang !== "en" && <LangSwitch setLang={setLang} t={t} />}
      </header>
      <form data-over-map className={css.ask} onSubmit={ask}>
        <p className={css.line}>{t("ask.line")}</p>
        <h1><label htmlFor="need">{t("ask.question")}</label></h1>
        <div className={css.field} data-listening={speak.phase === "listening" || undefined}>
          <Growing
            id="need" autoComplete="off" enterKeyHint="go" maxLength={MAX_ITEM}
            placeholder={speak.busy ? "" : example ?? undefined} value={need} readOnly={speak.busy}
            onValue={(text) => { setNeed(text); if (speak.note) speak.cancel(); if (!text) setSpoken(false); }}
          />
          {HAS_API && <Mic speak={speak} t={t} />}
          <button type="submit" disabled={speak.busy} aria-label={t("ask.submit")}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12H20M13 5l7 7-7 7" /></svg>
          </button>
          <TimeLine speak={speak} />
        </div>
        {speak.note && <p className={css.note} role="status">{speak.note}</p>}
        {!speak.busy && note && !speak.note && <p className={css.note} role="status">{note}</p>}
        {!speak.busy && (
          <p className={css.go} data-under={speak.note || note ? "" : undefined}>
            <LinkButton look="main" href={live}>{t("ask.live")}</LinkButton>
            <LinkButton href={`/replay/${state.started?.run ?? "pune-budget"}`}>{t("ask.hear")}</LinkButton>
          </p>
        )}
      </form>
      <section data-over-map className={css.ticker} data-wait={arrived ? undefined : ""}>
        {now === "gate" ? <ConsentCard state={state} answer={replay.answer} recorded={replay.recorded} t={t} />
          : now === "stopped" ? <p className={css.stopped} role="status">{t("gate.declined", { to })}</p>
          : found && lead ? <div className={css.found}><VerdictSlip key={found.call_id} seed={markSeed(lead.run, lead.shop.id)} shop={lead.shop} verdict={found} lang={runLang(state)} t={t} /></div>
          : <Ticker state={state} clock={clock} voices={voices} sound={Boolean(sound?.on) && !soundless} t={t} />}
        {voices && sound && now !== "gate" && now !== "stopped" && (
          <div className={css.sound}>
            <SoundSwitch {...{ sound, clock, levels, t }} failed={soundless} onRetry={replay.retry} onAgain={replay.done ? replay.restart : undefined} />
            {sound.on && <VoiceNote call={voices.calls.get(call?.call_id ?? "") ?? [...voices.calls.values()][0]} failed={soundless} t={t} />}
          </div>
        )}
        {/* Pune's searches had our agent on the line; Phaltan's were written out. */}
        <p className={css.recorded}>{t(state.started?.synthetic_shopkeeper ? "recorded.simulated" : "recorded")}</p>
      </section>
      <a data-over-map href="#how" className={css.more}>{t("how.label")}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2V13M3.5 8.5 8 13l4.5-4.5" /></svg></a>
      <MapCredit className={css.credit} night />
    </section>
  );
}
