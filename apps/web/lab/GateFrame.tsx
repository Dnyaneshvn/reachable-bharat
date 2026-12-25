"use client";

import { coverage, leads, openProposal } from "@reachable/run";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Mark } from "@/components/Mark.tsx";
import { Ticker } from "@/components/Ticker.tsx";
import { MapCredit, TownView } from "@/components/TownView.tsx";
import { townName, translator, type UiLang } from "@/lib/i18n/index.ts";
import { useSpeaking } from "@/lib/run/use-speaking.ts";
import { markSeed } from "@/scene/model.ts";
import css from "./GateFrame.module.css";
import type { FrameProps } from "./Lab.tsx";
import { gateShot } from "./shots.ts";

export function GateFrame({ replay, still, lang }: FrameProps) {
  const { state, clock, answer } = replay;
  const t = useMemo(() => translator(lang), [lang]);
  const speaking = useSpeaking(state, clock);
  const open = openProposal(state);
  const card = useRef<HTMLDivElement>(null);
  const asking = open?.proposal_id;

  // Focus lands on the question, not on an answer: Enter must never widen a search by accident.
  useEffect(() => { if (asking) card.current?.focus({ preventScroll: true }); }, [asking]);

  const answered = state.proposals.findLast((p) => p.accepted !== null);
  const declined = answered?.accepted === false;
  // The buyer has said yes and the first call there hasn't started: say so, not what the last shop said.
  const leaving = answered?.accepted === true && !state.calls.some((c) => c.started_at > answered.at);
  const to = (l: UiLang) => townName(open?.to_area?.name ?? answered?.to_area?.name ?? "", l);

  /** The same question from the facts in the run, for readers who don't read the buyer's language. */
  const ask = useCallback((l: UiLang) => {
    if (!open) return "";
    const say = translator(l);
    const from = townName(state.brief?.area.name ?? "", l);
    const { tried, reached } = coverage(state);
    const missed = tried - reached;
    return [
      reached > 0 && say.count("gate.no", reached, { from }),
      missed > 0 && say.count("gate.unreached", missed),
      say.count("gate.ask", open.new_leads ?? 0, { to: townName(open.to_area?.name ?? "", l) }),
    ].filter(Boolean).join(" ");
  }, [open, state]);

  const buyer = state.started?.buyer_lang.slice(0, 2) ?? "mr";
  const english = open?.message_en ?? ask("en");
  const main = lang === buyer ? open?.message : lang === "en" ? english : ask(lang);
  return (
    <div className={css.frame}>
      <TownView state={state} speaking={speaking} frame={gateShot} held={open !== null || declined} wide still={still} t={t} />
      <MapCredit className={css.credit} />
      {open ? (
        <div ref={card} className={css.card} role="dialog" aria-labelledby="gate-ask" tabIndex={-1}>
          <ul className={css.tried}>
            {leads(state).map((l) => (
              <li key={l.lead_id} data-verdict={l.verdict?.has_item}>
                <div><Mark seed={markSeed(l.run, l.shop.id)} look={l.verdict?.has_item ?? "empty"} /></div>
                <p>{l.shop.name}</p>
                <p>{l.verdict ? t(`verdict.${l.verdict.has_item}`) : ""}</p>
              </li>
            ))}
          </ul>
          <h1 id="gate-ask">{main}</h1>
          {lang !== "en" && <p lang="en" className={css.gloss}>{english}</p>}
          <div className={css.answers}>
            <button type="button" className={css.yes} onClick={() => answer(true)}>{t("gate.accept", { to: to(lang) })}</button>
            <button type="button" className={css.no} onClick={() => answer(false)}>{t("gate.decline")}</button>
          </div>
          <p className={css.nothing}>{t("gate.nothing")}</p>
        </div>
      ) : (
        <div className={css.after} role="status">
          {declined || leaving ? <p className={css.stopped}>{t(declined ? "gate.declined" : "gate.accepted", { to: to(lang) })}</p> : <Ticker state={state} clock={clock} t={t} />}
        </div>
      )}
    </div>
  );
}
