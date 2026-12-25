"use client";

import { activeCall } from "@reachable/run";
import { useMemo } from "react";
import { MapCredit, TownView } from "@/components/TownView.tsx";
import { Transcript } from "@/components/Transcript.tsx";
import { VerdictRing, VerdictSlip } from "@/components/Verdict.tsx";
import { Waveforms } from "@/components/Waveforms.tsx";
import { translator } from "@/lib/i18n/index.ts";
import { useSpeaking } from "@/lib/run/use-speaking.ts";
import { markSeed } from "@/scene/model.ts";
import css from "./CallFrame.module.css";
import type { FrameProps } from "./Lab.tsx";
import { callShot } from "./shots.ts";

export function CallFrame({ replay, still, lang }: FrameProps) {
  const { state, clock, playing } = replay;
  const t = useMemo(() => translator(lang), [lang]);
  const speaking = useSpeaking(state, clock);
  const call = activeCall(state) ?? state.calls.at(-1);
  const lead = state.leads.find((l) => l.lead_id === call?.lead_id);
  if (!call || !lead) return null;

  const verdict = state.verdicts[lead.lead_id];
  const judged = verdict?.call_id === call.call_id ? verdict : null;
  const seed = markSeed(lead.run, lead.shop.id);
  const from = state.leads.find((l) => l.lead_id === lead.referred_by);
  const facts = [lead.shop.place.name, lead.road_km !== undefined && `${lead.road_km} km`, lead.shop.phone_masked];
  return (
    <div className={css.frame}>
      <TownView state={state} speaking={speaking} frame={callShot} still={still} t={t} />
      <MapCredit className={css.credit} />
      <article className={css.card} aria-label={lead.shop.name}>
        <header className={css.head} key={call.call_id}>
          <div className={css.window}><VerdictRing seed={seed} live={call.status === "connected"} verdict={judged} /></div>
          <div className={css.who}>
            <p className={css.status} data-live={!call.ended || undefined}>
              {call.ended && call.status === "connected" ? t("status.ended") : t(`status.${call.status ?? "dialing"}`)}
            </p>
            <h1>{lead.shop.name}</h1>
            <p className={css.facts}>{facts.filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}</p>
            {from && <p className={css.via}>{t("call.referredBy", { shop: from.shop.name })}</p>}
          </div>
          <p className={css.sure} data-verdict={judged?.has_item}>
            {judged?.p_yes != null && (<><strong>{Math.round(judged.p_yes * 100)}%</strong><span>{t("call.sure")}</span></>)}
          </p>
        </header>
        <Waveforms key={call.call_id} events={state.events} call={call} clock={clock} playing={playing} t={t} />
        <div className={css.talk}><Transcript key={call.call_id} events={state.events} call={call} clock={clock} t={t} /></div>
        {judged && <VerdictSlip key={judged.call_id} seed={seed} shop={lead.shop.name} verdict={judged} t={t} />}
      </article>
    </div>
  );
}
