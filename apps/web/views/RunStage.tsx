"use client";

import type { RunState } from "@reachable/run";
import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { BriefCard } from "@/components/BriefCard.tsx";
import { CallCard } from "@/components/CallCard.tsx";
import { ConsentCard } from "@/components/ConsentCard.tsx";
import { Logo } from "@/components/Logo.tsx";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { Ledger } from "@/components/Ledger.tsx";
import { MapCredit, TownView } from "@/components/TownView.tsx";
import { townName, translator, type UiLang } from "@/lib/i18n/index.ts";
import type { TownId } from "@/lib/map/towns.ts";
import type { Clock } from "@/lib/run/clock.ts";
import type { Levels } from "@/lib/run/levels.ts";
import { phase } from "@/lib/run/phase.ts";
import { useLoud, useSpeaking } from "@/lib/run/use-speaking.ts";
import type { Voices } from "@/lib/run/voices.ts";
import css from "./RunStage.module.css";
import { SHOTS } from "./shots.ts";

interface Props {
  state: RunState;
  clock: Clock;
  playing: boolean;
  lang: UiLang;
  setLang(lang: UiLang): void;
  answer(accepted: boolean): void;
  recorded?: boolean | null;
  still?: boolean;
  /** This run may leave town, so fetch the road to Baramati early. */
  wide?: boolean;
  /** The town the search starts in. */
  start?: TownId | undefined;
  levels?: Levels | undefined;
  voices?: Voices | null | undefined;
  sound?: boolean | undefined;
  soundless?: boolean | undefined;
  /** Shown instead of what the run would show, e.g. before there is a run. */
  panel?: ReactNode;
  origin?: string;
  /** Something the viewer must know about this run, kept in sight above the panel. */
  notice?: string | undefined;
  callActions?: ReactNode;
  /** Under the last line of the ledger, or under the message when a search was stopped. */
  after?: ReactNode;
  /** Under everything, e.g. the player. */
  children?: ReactNode;
}

/** One run, watched: the town on one side and, beside it, whatever the run is up to. */
export function RunStage({ state, clock, playing, lang, setLang, answer, recorded, still = false, wide = false, start, levels, voices, sound, soundless, panel, origin, notice, callActions, after, children }: Props) {
  const t = useMemo(() => translator(lang), [lang]);
  const speaking = useSpeaking(state, clock, voices);
  const loud = useLoud(levels, clock, speaking);
  const now = phase(state);
  const to = townName(state.proposals.at(-1)?.to_area?.name ?? "", lang);
  const note = notice && <p role="note" className={css.notice}>{notice}</p>;
  return (
    <div className={css.page}>
      <main className={css.stage} data-phase={panel ? "panel" : now}>
        <TownView state={state} speaking={speaking} loud={loud} frame={SHOTS[now]} held={now === "gate" || now === "stopped"} wide={wide} {...(start && { start })} still={still} {...(origin && { origin })} t={t} />
        <header data-over-map className={css.top}>
          <Link href="/" className={css.brand} aria-label={t("nav.home")}><Logo name={t("brand")} /></Link>
          <LangSwitch setLang={setLang} t={t} />
        </header>
        {(now === "leaving" || now === "stopped") && !panel && <div className={css.shade} aria-hidden="true" />}
        <MapCredit className={css.credit} />
        {panel ? <div data-over-map className={css.panel}>{panel}</div>
          : now === "brief" ? <div data-over-map className={`${css.panel} ${css.fits}`}>{note}<BriefCard state={state} t={t} /></div>
          : now === "call" ? <div data-over-map className={`${css.panel} ${css.fits}`}>{note}<CallCard {...{ state, clock, playing, levels, voices, sound, soundless, t }} actions={callActions} /></div>
          : now === "gate" ? <div data-over-map className={css.gate}><ConsentCard state={state} answer={answer} recorded={recorded} t={t} /></div>
          : now === "ledger" ? <div data-over-map className={css.panel} tabIndex={0} key="ledger">{note}<Ledger state={state} t={t}>{after}</Ledger></div>
          : (
            <div data-over-map className={css.note} role="status">
              <p>{t(now === "leaving" ? "gate.accepted" : "gate.declined", { to })}</p>
              {now === "stopped" && after}
            </div>
          )}
      </main>
      {children}
    </div>
  );
}
