import { activeCall, type RunState } from "@reachable/run";
import type { ReactNode } from "react";
import { runLang, shopName, type Translate } from "@/lib/i18n/index.ts";
import type { Clock } from "@/lib/run/clock.ts";
import type { Levels } from "@/lib/run/levels.ts";
import { markSeed } from "@/scene/model.ts";
import css from "./CallCard.module.css";
import { ShopName } from "./ShopName.tsx";
import type { Voices } from "@/lib/run/voices.ts";
import { Transcript } from "./Transcript.tsx";
import { VerdictRing, VerdictSlip } from "./Verdict.tsx";
import { VoiceNote } from "./VoiceNote.tsx";
import { Waveforms } from "./Waveforms.tsx";

interface Props {
  state: RunState;
  clock: Clock;
  playing: boolean;
  /** Measured levels, for a live call. Recordings leave it out. */
  levels?: Levels | undefined;
  /** A recording's voices, and whether they can be heard right now. */
  voices?: Voices | null | undefined;
  sound?: boolean | undefined;
  soundless?: boolean | undefined;
  /** What can be done about this call: hang up, take another. */
  actions?: ReactNode;
  t: Translate;
}

/** The latest call: who, the two voices, every word, and how it came out. */
export function CallCard({ state, clock, playing, levels, voices, sound = false, soundless = false, actions, t }: Props) {
  const call = activeCall(state) ?? state.calls.at(-1);
  const lead = state.leads.find((l) => l.lead_id === call?.lead_id);
  if (!call || !lead) return null;

  const name = shopName(lead.shop, t.lang);
  const verdict = state.verdicts[lead.lead_id];
  const judged = verdict?.call_id === call.call_id ? verdict : null;
  const seed = markSeed(lead.run, lead.shop.id);
  const from = state.leads.find((l) => l.lead_id === lead.referred_by);
  const missed = call.status === "no_answer" || call.status === "busy" || call.status === "failed";
  const facts = [lead.shop.place.name, lead.road_km !== undefined && `${lead.road_km} km`, lead.shop.phone_masked];
  return (
    <article className={css.card} aria-label={name}>
      <header className={css.head} key={call.call_id}>
        <div className={css.window}><VerdictRing seed={seed} live={call.status === "connected"} verdict={judged} /></div>
        <div className={css.who}>
          <p className={css.status} data-live={!call.ended || undefined}>
            {t(call.ended && !missed ? "status.ended" : `status.${call.status ?? "dialing"}`)}
          </p>
          <h1><ShopName shop={lead.shop} lang={t.lang} /></h1>
          <p className={css.facts}>{facts.filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}</p>
          {from && <p className={css.via}>{t("call.referredBy", { shop: shopName(from.shop, t.lang) })}</p>}
        </div>
        <p className={css.sure} data-verdict={judged?.has_item}>
          {judged?.p_yes != null && (<><strong>{Math.round(judged.p_yes * 100)}%</strong><span>{t("call.sure")}</span></>)}
        </p>
      </header>
      <Waveforms key={`w-${call.call_id}`} events={state.events} call={call} clock={clock} playing={playing} levels={levels} voices={voices} t={t} />
      <div className={css.talk}><Transcript key={call.call_id} events={state.events} call={call} clock={clock} voices={voices} sound={sound && !soundless} t={t} /></div>
      {sound && Boolean(voices?.calls.get(call.call_id)?.urls.length) && <div className={css.voices}><VoiceNote call={voices?.calls.get(call.call_id)} failed={soundless} t={t} /></div>}
      {actions && <div className={css.actions}>{actions}</div>}
      {judged && <div className={css.slip}><VerdictSlip key={judged.call_id} seed={seed} shop={lead.shop} verdict={judged} reached={call.ended?.reached} lang={runLang(state)} t={t} /></div>}
    </article>
  );
}
