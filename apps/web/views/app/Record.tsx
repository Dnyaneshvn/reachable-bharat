"use client";

import { reduceAll, type RunEvent } from "@reachable/run";
import { useEffect, useMemo, useRef } from "react";
import { ShopName } from "@/components/ShopName.tsx";
import { endedLine } from "@/lib/app/ended.ts";
import { roadKm, rupees, shopName, townName, type Translate } from "@/lib/i18n/index.ts";
import { minutes, recordOf, type AskStep, type CallStep } from "@/lib/run/record.ts";
import type { Voices } from "@/lib/run/voices.ts";
import { Listen } from "./Listen.tsx";
import css from "./Record.module.css";

interface Props {
  /** Null while they are on their way. */
  events: readonly RunEvent[] | null;
  /** The search couldn't be read. */
  lost?: boolean | undefined;
  voices?: Voices | null | undefined;
  /** English under each line. */
  english: boolean;
  onBack(): void;
  t: Translate;
}

/** Everything in one search, in order, as its events have it. Over the whole page; on a phone, a screen of its own. */
export function Record({ events, lost, voices, english, onBack, t }: Props) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    back.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onBack(); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [onBack]);
  return (
    <section className={css.record} role="dialog" aria-modal="true" aria-labelledby="record-title">
      <header className={css.top}>
        <button ref={back} type="button" className={css.back} onClick={onBack}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>{t("record.back")}
        </button>
      </header>
      <div className={css.page}>
        <h1 id="record-title">{t("record.title")}</h1>
        {events ? <Everything events={events} voices={voices} english={english} t={t} />
          : <p className={css.quiet} role="status">{t(lost ? "record.lost" : "record.loading")}</p>}
      </div>
    </section>
  );
}

function Everything({ events, voices, english, t }: { events: readonly RunEvent[]; voices?: Voices | null | undefined; english: boolean; t: Translate }) {
  const record = useMemo(() => recordOf(events), [events]);
  const state = useMemo(() => reduceAll(events), [events]);
  const ended = endedLine(state, t);
  const { brief, lang } = record;
  let n = 0;
  return (
    <ol className={css.steps}>
      {brief && (
        <li>
          <h2>{t("record.asked")}</h2>
          <p className={css.big} lang={lang}>{brief.item}</p>
          {english && brief.item_en && brief.item_en !== brief.item && <p className={css.en} lang="en">{brief.item_en}</p>}
          <p className={css.quiet}>
            {[...brief.must_have, brief.budget_inr !== undefined && t("brief.budget", { price: rupees(brief.budget_inr) }),
              t("brief.area", { km: brief.area.radius_km, place: townName(brief.area.name, t.lang) })].filter(Boolean).join(" · ")}
          </p>
        </li>
      )}
      {record.questions.length > 0 && (
        <li>
          <h2>{t("record.questions")}</h2>
          <dl className={css.qa}>
            {record.questions.map((q) => (
              <div key={q.question_id}>
                <dt><span lang={lang}>{q.text}</span>{english && q.text_en && q.text_en !== q.text && <span className={css.en} lang="en">{q.text_en}</span>}</dt>
                <dd lang={q.answer ? lang : undefined}>{q.answer ?? t(q.answer === null ? "record.skipped" : "record.unanswered")}</dd>
              </div>
            ))}
          </dl>
        </li>
      )}
      {record.steps.map((step) => step.kind === "call"
        ? <Call key={step.call_id} step={step} n={++n} simulated={record.simulated} voices={voices} events={events} english={english} t={t} />
        : <Ask key={step.proposal_id} step={step} english={english} lang={lang} t={t} />)}
      {record.end ? (
        <li data-end={ended?.kind}>
          <h2>{t("record.end")}</h2>
          {ended && <p className={css.ended}>{ended.parts.join(" · ")}</p>}
          {record.end.seconds !== null && <p className={css.quiet}>{t("record.took", { time: minutes(record.end.seconds, { min: t("time.min"), s: t("time.s") }), n: record.end.calls })}</p>}
          {record.end.summary && <>
            <h3>{t("record.said")}</h3>
            <p lang={lang}>{record.end.summary.text}</p>
            {english && record.end.summary.text_en !== record.end.summary.text && <p className={css.en} lang="en">{record.end.summary.text_en}</p>}
          </>}
        </li>
      ) : events.length > 0 && <li><p className={css.quiet}>{t("record.going")}</p></li>}
    </ol>
  );
}

function Call({ step, n, simulated, voices, events, english, t }: { step: CallStep; n: number; simulated: boolean; voices?: Voices | null | undefined; events: readonly RunEvent[]; english: boolean; t: Translate }) {
  const { shop, verdict } = step;
  const missed = step.status === "no_answer" || step.status === "busy" || step.status === "failed";
  const how = [
    step.rang_s !== null && t("record.rang", { s: step.rang_s }),
    missed ? t(`status.${step.status!}`) : step.reached && step.duration_s !== null && t("record.talked", { time: minutes(Math.round(step.duration_s), { min: t("time.min"), s: t("time.s") }) }),
  ].filter(Boolean).join(" · ");
  const judged = verdict && [
    t(`record.has.${verdict.has_item}`),
    verdict.p_yes !== null && t("record.sure", { n: Math.round(verdict.p_yes * 100) }),
    verdict.price_inr !== undefined && rupees(verdict.price_inr),
    step.over && t("record.over"),
  ].filter(Boolean).join(", ");
  return (
    <li data-call={verdict?.has_item ?? "unknown"} data-over={step.over || undefined}>
      <h2>{t("record.call", { n })}{step.attempt > 1 && `, ${t("record.again", { n: step.attempt })}`}</h2>
      <p className={css.shop}><ShopName shop={shop} lang={t.lang} />{simulated && <em className={css.tag}>{t("shop.simulated")}</em>}</p>
      <p className={css.quiet}>{[shop.place.name, roadKm(step, t), step.from && t("record.from", { shop: shopName(step.from, t.lang) })].filter(Boolean).join(" · ")}</p>
      {how && <p className={css.quiet}>{how}</p>}
      {step.said.length > 0 && (
        <ol className={css.said}>
          {step.said.map((s) => (
            <li key={s.turn_id} data-speaker={s.speaker}>
              <b>{t(`speaker.${s.speaker}`)}</b>
              <span><span lang={s.lang}>{s.text}</span>{english && s.gloss_en && s.gloss_en !== s.text && <span className={css.en} lang="en">{s.gloss_en}</span>}</span>
            </li>
          ))}
        </ol>
      )}
      {voices?.calls.get(step.call_id)?.urls.length ? <Listen events={events} callId={step.call_id} voices={voices} shop={shopName(shop, t.lang)} t={t} /> : null}
      {judged && <p className={css.verdict} data-has={verdict.has_item} data-over={step.over || undefined}>{judged}</p>}
      {verdict?.note && <p className={css.quiet} lang="en">{t("record.noted", { note: verdict.note })}</p>}
      {step.named.map((x) => <p key={x.name} className={css.quiet}>{t("record.named", { shop: [x.name, x.place_hint].filter(Boolean).join(", ") })}</p>)}
    </li>
  );
}

function Ask({ step, english, lang, t }: { step: AskStep; english: boolean; lang: string | undefined; t: Translate }) {
  return (
    <li data-ask="">
      <h2>{t(`record.ask.${step.about}`)}</h2>
      <p lang={lang}>{step.message}</p>
      {english && step.message_en && step.message_en !== step.message && <p className={css.en} lang="en">{step.message_en}</p>}
      <p className={css.answer}>{t(step.accepted === null ? "record.waiting" : step.accepted ? "record.yes" : "record.no")}</p>
    </li>
  );
}
