"use client";

import { leads, openProposal, type RunState } from "@reachable/run";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/Button.tsx";
import { Ledger } from "@/components/Ledger.tsx";
import { Mark } from "@/components/Mark.tsx";
import { Pausing } from "@/components/Pausing.tsx";
import { ShopName } from "@/components/ShopName.tsx";
import { ShownAs } from "@/components/ShownAs.tsx";
import { Transcript } from "@/components/Transcript.tsx";
import { VerdictRing } from "@/components/Verdict.tsx";
import { VoiceNote } from "@/components/VoiceNote.tsx";
import { Waveforms } from "@/components/Waveforms.tsx";
import { named, rows, type Row, type Stage } from "@/lib/app/rows.ts";
import type { ShownChoice } from "@/lib/app/shown.ts";
import { roadKm, rupees, shopName, townName, type Translate } from "@/lib/i18n/index.ts";
import { question } from "@/lib/run/ask.ts";
import { isSynthetic } from "@/lib/run/flags.ts";
import { answerOf, overLimit, unpriced, withinLimit } from "@/lib/run/outcome.ts";
import type { Clock } from "@/lib/run/clock.ts";
import type { Levels } from "@/lib/run/levels.ts";
import type { Voices } from "@/lib/run/voices.ts";
import { phase } from "@/lib/run/phase.ts";
import { markSeed } from "@/scene/model.ts";
import { endedLine } from "@/lib/app/ended.ts";
import { Listen, Playback } from "./Listen.tsx";
import { Questions, type Asking } from "./Questions.tsx";
import css from "./RunPage.module.css";

export interface Run {
  state: RunState;
  clock: Clock;
  playing: boolean;
  /** Measured levels, once there is a voice to measure. */
  levels?: Levels | undefined;
  /** A recording's voices, whether they are on, and whether this call's failed to load. */
  voices?: Voices | null | undefined;
  sound?: boolean | undefined;
  /** What the calls' lines are shown in. */
  shown: ShownChoice;
  soundless?: boolean | undefined;
  begin(): void;
  /** Start was pressed and no shop has been called yet. */
  begun: boolean;
  answer(accepted: boolean): void;
  answering: boolean;
  /** What the recorded buyer answered. Null in a live search. */
  recorded: boolean | null;
  /** Leave out for a recording: nobody can walk into one of its calls. */
  live?: {
    taken: readonly string[];
    take(leadId: string): void;
    pickUp(): void;
    hangUp(): void;
    speaking: boolean;
  } | undefined;
  /** The questions before the plan. */
  asking?: Asking | undefined;
  /** What went wrong, while the search goes on. */
  hitch?: string | null | undefined;
}

interface Props {
  run: Run;
  stage: Stage;
  /** Whose shops these are: shown with the plan and with the result. */
  honest: { plan: string; live: string; result: string };
  onChange(): void;
  onAgain(): void;
  /** Opens the whole record of this search. */
  onRecord?(): void;
  /** How long it takes, and the offer to say when it's done: a live search only. */
  tell?: ReactNode;
  /** The result's way on, when it isn't another search. */
  again?: string | undefined;
  t: Translate;
}

/**
 * A search on one page of the notebook. Every shop is a line on the same thread: the plan is the lines, a call opens one
 * of them, and the question stands where the thread stops. Only the result is a new page.
 */
export function RunPage({ run, stage, honest, onChange, onAgain, onRecord, tell, again, t }: Props) {
  const { state, hitch } = run;
  if (stage === "reading") return <div className={css.reading} data-focus="" tabIndex={-1}><Pausing>{t("app.reading")}</Pausing></div>;
  if (stage === "asking" && run.asking) return (
    <>
      <Questions asking={run.asking} t={t} />
      {hitch && <p role="alert" className={css.hitch}>{hitch}</p>}
    </>
  );
  if (stage === "result") return <Result {...{ state, onAgain, onRecord, again, t }} shown={run.shown} voices={run.voices} honest={honest.result} />;
  return (
    <section className={css.run} data-stage={stage}>
      <Brief state={state} small={stage !== "plan"} honest={honest.live} tell={tell} t={t} />
      <Shops run={run} stage={stage} t={t} />
      {stage === "plan" && (
        <div className={css.plan}>
          <p id="order">{t(state.brief?.budget_inr === undefined ? "app.order" : "app.order.budget")}</p>
          <p className={css.honest}>{honest.plan}</p>
          {run.begun && <Pausing>{t("app.starting")}</Pausing>}
        </div>
      )}
      {stage === "plan" && !run.begun && (
        <div className={`${css.act} ${css.start}`}>
          <Button data-focus="" aria-describedby="order" onClick={run.begin}>{t("app.start")}</Button>
          <Button look="plain" onClick={onChange}>{t("app.change")}</Button>
        </div>
      )}
      {stage === "gate" && <Gate run={run} t={t} />}
      {hitch && <p role="alert" className={css.hitch}>{hitch}</p>}
    </section>
  );
}

/** What it is looking for, in the words the shops will hear, with English under them. */
function Brief({ state, small, honest, tell, t }: { state: RunState; small: boolean; honest: string; tell?: ReactNode; t: Translate }) {
  const { brief } = state;
  if (!brief) return null;
  const { area } = brief;
  return (
    <header className={css.brief} data-small={small || undefined}>
      <i className={css.you} aria-hidden="true" />
      {!small && <p className={css.kicker}>{t("brief.title")}</p>}
      {/* What was typed at the start, become the page's title: "750 W drill · up to ₹3,000". */}
      <h1 lang={t.lang === "en" && brief.item_en ? "en" : state.started?.buyer_lang}>
        {(t.lang === "en" && brief.item_en) || brief.item}
        {brief.budget_inr !== undefined && <span className={css.limit}> · {t("brief.budget", { price: rupees(brief.budget_inr) })}</span>}
      </h1>
      {t.lang !== "en" && brief.item_en && brief.item_en !== brief.item && <p lang="en" className={css.gloss}>{brief.item_en}</p>}
      {tell}
      {/* Calls are never shown without saying who answers them. */}
      {small && <p className={css.honest}>{honest}</p>}
      {!small && <p className={css.limits}>
        {[...brief.must_have, t("brief.area", { km: area.radius_km, place: townName(area.name, t.lang) })].filter(Boolean).join(" · ")}
      </p>}
    </header>
  );
}

function Shops({ run, stage, t }: { run: Run; stage: Stage; t: Translate }) {
  const { state } = run;
  const all = rows(state);
  const now = all.find((r) => r.when === "now")?.call?.call_id;
  const list = useRef<HTMLOListElement>(null);
  // The call being made is what the page is for: bring it into view. Only the column scrolls.
  useEffect(() => {
    if (now) list.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [now]);
  const leaving = phase(state) === "leaving";
  const to = townName(state.proposals.at(-1)?.to_area?.name ?? "", t.lang);
  // One at a time: the visitor has one microphone.
  const waiting = run.live?.taken.some((id) => all.some((r) => r.lead.lead_id === id && r.when !== "past"));
  return (
    <ol ref={list} className={css.shops} aria-label={t("app.shops")}>
      {all.map((row, i) => (
        <li key={row.lead.lead_id} data-when={row.when} data-status={row.when === "now" ? row.call?.status ?? "dialing" : undefined} data-verdict={row.when === "past" ? row.lead.verdict?.has_item ?? "unknown" : undefined} data-over={(row.when === "past" && overLimit(state, row.lead)) || undefined} aria-current={row.when === "now" || undefined}>
          <span className={css.n} aria-hidden="true">{i + 1}</span>
          {row.when === "now" ? <Call run={run} row={row} t={t} /> : <Folded {...{ row, run, stage, t }} free={!waiting} />}
        </li>
      ))}
      {named(state).map((n) => (
        <li key={n.name} data-when="named">
          <span className={css.mark}><Mark small seed={n.name} look="empty" /></span>
          <div className={css.who}><p className={css.name}>{n.name}</p><p>{[t("app.named"), n.hint].filter(Boolean).join(" · ")}</p></div>
        </li>
      ))}
      {leaving && <li data-when="named" className={css.leaving}><p role="status">{t("gate.accepted", { to })}</p></li>}
    </ol>
  );
}

/** A shop that isn't being called right now, on one line. */
function Folded({ row, run, stage, free, t }: { row: Row; run: Run; stage: Stage; free: boolean; t: Translate }) {
  const { lead, when } = row;
  const { shop, verdict } = lead;
  const over = overLimit(run.state, lead);
  const mine = run.live?.taken.includes(lead.lead_id);
  const where = [shop.place.name, roadKm(lead, t)].filter(Boolean).join(" · ");
  return (
    <>
      <span className={css.mark}><Mark small seed={markSeed(lead.run, shop.id)} look={when === "past" ? verdict?.has_item ?? "unknown" : "empty"} /></span>
      <div className={css.who}>
        <p className={css.name}>
          {lead.source === "referral" && <span className={css.via}>{t("map.referred")}</span>}
          <ShopName shop={shop} lang={t.lang} />
        </p>
        {when === "next" && <p className={css.where}>{where}</p>}
      </div>
      {when === "past" ? <p className={css.word} data-over={over || undefined}>{t(`verdict.${answerOf(run.state, lead)}`)}{verdict?.price_inr !== undefined && <span>{rupees(verdict.price_inr)}</span>}{unpriced(verdict) && <small>{t("verdict.unpriced")}</small>}</p>
        : mine ? <p className={css.mine}>{t("app.taken")}</p>
        : stage === "live" && run.live && free ? <button type="button" className={css.take} onClick={() => run.live!.take(lead.lead_id)} aria-label={`${t("app.take")}: ${shopName(shop, t.lang)}`}>{t("app.take")}</button>
        : null}
    </>
  );
}

/** The line that is open: who, the two voices, every word. */
function Call({ run, row, t }: { run: Run; row: Row; t: Translate }) {
  const { state, clock, playing, levels, live, voices, sound = false, soundless = false } = run;
  const { lead } = row;
  const call = row.call!;
  const judged = lead.verdict?.call_id === call.call_id ? lead.verdict : null;
  const over = judged !== null && overLimit(state, lead);
  const missed = call.status === "no_answer" || call.status === "busy" || call.status === "failed";
  const from = state.leads.find((l) => l.lead_id === lead.referred_by);
  const mine = live?.taken.includes(lead.lead_id) && !call.ended;
  const ringing = call.status !== "connected" && !missed;
  return (
    <>
      <span className={css.mark}><VerdictRing key={call.call_id} seed={markSeed(lead.run, lead.shop.id)} live={call.status === "connected"} verdict={judged} /></span>
      <div className={css.who}>
        <p className={css.status} data-verdict={judged?.has_item} data-over={over || undefined}>
          {judged ? t(`verdict.${answerOf(state, lead)}`) : t(call.ended && !missed ? "status.ended" : `status.${call.status ?? "dialing"}`)}
          {judged?.price_inr !== undefined && <b>{rupees(judged.price_inr)}</b>}
          {unpriced(judged) && <span>{t("verdict.unpriced")}</span>}
          {judged?.p_yes != null && <span>{t("call.sure")}: {Math.round(judged.p_yes * 100)}%</span>}
        </p>
        <h2 className={css.name}><ShopName shop={lead.shop} lang={t.lang} /></h2>
        <p>{[lead.shop.place.name, roadKm(lead, t)].filter(Boolean).join(" · ")}</p>
        {from && <p>{t("call.referredBy", { shop: shopName(from.shop, t.lang) })}</p>}
      </div>
      <div className={css.talk}>
        <Waveforms key={call.call_id} events={state.events} call={call} clock={clock} playing={playing} levels={levels} voices={voices} t={t} />
        <ShownAs shown={run.shown} t={t} />
        <Transcript key={`t-${call.call_id}`} shown={run.shown.as} events={state.events} call={call} clock={clock} voices={voices} sound={sound && !soundless} t={t} />
        {sound && <VoiceNote call={voices?.calls.get(call.call_id)} failed={soundless} t={t} />}
      </div>
      {mine && (
        <div className={css.answer}>
          <p role="alert">{t(live!.speaking ? "app.yours.on" : "app.yours", { shop: shopName(lead.shop, t.lang) })}</p>
          {live!.speaking ? <Button onClick={live!.hangUp}>{t("try.hangup")}</Button>
            : ringing && <Button autoFocus onClick={live!.pickUp}>{t("try.pickup")}</Button>}
        </div>
      )}
    </>
  );
}

/** The thread stops at a bar. Nothing on the page or the map moves until one of the two is pressed. */
function Gate({ run, t }: { run: Run; t: Translate }) {
  const { state, answer, answering, recorded } = run;
  const box = useRef<HTMLDivElement>(null);
  const open = openProposal(state);
  const id = open?.proposal_id;
  // The question gets the focus, not an answer: Enter must never widen a search by accident.
  useEffect(() => { if (id) box.current?.focus(); }, [id]);
  if (!open) return null;
  const { mine, english } = question(state, open, t.lang);
  const to = open.to_area && townName(open.to_area.name, t.lang);
  return (
    <div ref={box} role="alertdialog" aria-labelledby="gate-ask" aria-describedby="gate-still" tabIndex={-1} className={css.gate}>
      <i className={css.bar} aria-hidden="true" />
      <h2 id="gate-ask" lang={t.lang}>{mine}</h2>
      {english !== mine && <p lang="en" className={css.gloss}>{english}</p>}
      <div className={css.act}>
        <Button disabled={answering || recorded === false} onClick={() => answer(true)}>{to ? t("gate.accept", { to }) : t("gate.go")}</Button>
        <Button look={recorded === false ? "main" : "plain"} disabled={answering} onClick={() => answer(false)}>{t("gate.decline")}</Button>
      </div>
      <p id="gate-still" className={css.still}>
        {answering ? t("app.answering") : t("gate.nothing")}{recorded !== null && ` ${t(recorded ? "gate.recorded.yes" : "gate.recorded.no")}`}
      </p>
    </div>
  );
}

/** The answer first: who has it, for how much, how far, and how long it took. Then the call, and everything. */
function Outcome({ state, voices, shown, onRecord, t }: { state: RunState; voices?: Voices | null | undefined; shown: ShownChoice; onRecord?: (() => void) | undefined; t: Translate }) {
  const [hearing, setHearing] = useState(false);
  const ended = endedLine(state, t);
  if (!ended) return null;
  const call = ended.lead && state.calls.findLast((c) => c.lead_id === ended.lead!.lead_id && c.turns.length > 0);
  return (
    <header className={css.outcome} data-end={ended.kind}>
      <h1>{ended.parts.map((p, i) => <span key={p} data-long={p.length > 18 || undefined}>{i > 0 && <i aria-hidden="true"> · </i>}{p}</span>)}</h1>
      <div className={css.ways}>
        {call && <button type="button" aria-expanded={hearing} onClick={() => setHearing(!hearing)}>{t(hearing ? "result.hear.close" : "result.hear")}</button>}
        {onRecord && <button type="button" onClick={onRecord}>{t("result.all")}</button>}
      </div>
      {hearing && call && <Playback events={state.events} callId={call.call_id} voices={voices} shown={shown} t={t} />}
    </header>
  );
}

function Result({ state, voices, shown, honest, onAgain, onRecord, again, t }: { state: RunState; voices?: Voices | null | undefined; shown: ShownChoice; honest: string; onAgain(): void; onRecord?: (() => void) | undefined; again?: string | undefined; t: Translate }) {
  const all = leads(state);
  const called = all.filter((l) => state.calls.some((c) => c.lead_id === l.lead_id));
  // Found is within the limit. A shop that has it for more is told as that, in amber, never as found.
  const found = called.some((l) => withinLimit(state, l));
  const over = called.filter((l) => overLimit(state, l)).length;
  const refused = state.proposals.findLast((p) => p.accepted === false);
  const listen = (leadId: string, shop: string) => {
    // Its latest call that somebody answered: a shop can be called twice.
    const call = state.calls.findLast((c) => c.lead_id === leadId && c.turns.length > 0);
    return call && <Listen key={call.call_id} events={state.events} callId={call.call_id} voices={voices} shown={shown} shop={shop} t={t} />;
  };
  const from = townName(state.brief?.area.name ?? "", t.lang);
  // Once it has gone further, the shops are no longer all where the search began.
  const farther = state.proposals.some((p) => p.accepted);
  const none = called.filter((l) => l.verdict?.has_item === "no").length;
  const silent = called.filter((l) => !state.calls.some((c) => c.lead_id === l.lead_id && c.ended?.reached)).length;
  const unsaid = called.filter((l) => answerOf(state, l) === "unsaid").length;
  // The older recordings were written, English and all.
  const translated = isSynthetic(state.started) && state.calls.some((c) => c.turns.some((turn) => turn.gloss_en));
  const end: ReactNode = (
    <div className={css.end}>
      <p className={css.honest}>{honest}</p>
      {translated && shown.as !== "original" && <p className={css.honest}>{t("shown.credit")}</p>}
      <div className={css.act}><Button onClick={onAgain}>{again ?? t("app.again")}</Button></div>
    </div>
  );
  return (
    <section className={css.result} data-focus="" tabIndex={-1}>
      <Outcome state={state} voices={voices} shown={shown} onRecord={onRecord} t={t} />
      {!found && (
        // A shop that never answered may well have it, so "nobody" is only for when everybody said no.
        <div className={css.none}>
          <p className={css.why}>{state.ended?.reason === "stopped" ? t("app.halted")
            : over > 0 && state.brief?.budget_inr !== undefined ? t.count("app.none.over", over, { price: rupees(state.brief.budget_inr) })
            : none === called.length ? t("app.none")
            : [t("app.none.unsure"), silent > 0 && t.count("app.none.silent", silent)].filter(Boolean).join(" · ")}</p>
          <p>
            {[none > 0 && (farther ? t.count("app.none.no", none) : t.count("gate.no", none, { from })), silent > 0 && t.count("gate.unreached", silent), unsaid > 0 && t.count("app.none.unsaid", unsaid),
              refused?.to_area && t("gate.declined", { to: townName(refused.to_area.name, t.lang) })].filter(Boolean).join(" ")}
          </p>
          {state.ended?.reason === "exhausted" && <p>{t("app.none.next")}</p>}
        </div>
      )}
      {state.summary ? <Ledger state={state} t={t} under={(l) => listen(l.lead_id, shopName(l.shop, t.lang))}>{end}</Ledger> : (
        <div className={css.short}>
          <ol className={css.shops}>
            {rows(state).filter((r) => r.call).map((r) => (
              <li key={r.lead.lead_id} data-when="past" data-verdict={r.lead.verdict?.has_item ?? "unknown"} data-over={overLimit(state, r.lead) || undefined}>
                <span className={css.mark}><Mark small seed={markSeed(r.lead.run, r.lead.shop.id)} look={r.lead.verdict?.has_item ?? "unknown"} /></span>
                <div className={css.who}><p className={css.name}><ShopName shop={r.lead.shop} lang={t.lang} /></p>{listen(r.lead.lead_id, shopName(r.lead.shop, t.lang))}</div>
                <p className={css.word}>{t(`verdict.${answerOf(state, r.lead)}`)}</p>
              </li>
            ))}
          </ol>
          {end}
        </div>
      )}
    </section>
  );
}
