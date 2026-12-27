"use client";

import { ranked, type LeadView, type RunState } from "@reachable/run";
import { Fragment, useId, useRef, useState, type ReactNode } from "react";
import { answerOf, overLimit, toGoTo, unpriced, type AnswerWord } from "@/lib/run/outcome.ts";
import { roadKm, rupees, runLang, shopName, townName, type Translate } from "@/lib/i18n/index.ts";
import type { Speaks } from "@/lib/speaks/index.ts";
import { markSeed } from "@/scene/model.ts";
import { Button } from "./Button.tsx";
import css from "./Ledger.module.css";
import { Mark } from "./Mark.tsx";
import { ShopName } from "./ShopName.tsx";
import { Answer, VerdictRing } from "./Verdict.tsx";

/**
 * What the search came to. The shop to go to is most of it: its mark with how sure we are around it, the name, the price.
 * Everyone else who was called is a line each. `children` goes under the last line. `top` is a short one, for the landing.
 * `under` goes with each shop: its call, to play back.
 */
export function Ledger({ state, t, top, under, children }: { state: RunState; t: Translate; top?: number; under?(lead: LeadView): ReactNode; children?: ReactNode }) {
  const { summary, brief, started } = state;
  if (!summary) return null;
  const all = ranked(state);
  const called = all.filter((l) => l.verdict);
  const found = toGoTo(state, called);
  const rest = called.filter((l) => !found.includes(l));
  const skipped = all.filter((l) => !l.verdict);
  const date = new Date(started?.at ?? summary.at).toLocaleDateString(`${t.lang}-IN-u-nu-latn`, { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const [Title, Name] = top ? ["h4", "h5"] as const : ["h1", "h2"] as const;
  const inBuyersWords = t.lang !== "en";
  const lang = runLang(state);
  return (
    <article className={css.result} data-top={top ? "" : undefined} aria-labelledby="ledger-title">
      <header className={css.head}>
        <Title id="ledger-title">{t.lang === "en" ? brief?.item_en ?? brief?.item : brief?.item}</Title>
        <p>{townName(brief?.area.name ?? "", t.lang)}, {date}</p>
      </header>
      {found.map((lead) => <Pick key={lead.lead_id} lead={lead} over={overLimit(state, lead)} lang={lang} Name={Name} t={t}>{under?.(lead)}</Pick>)}
      {!top && <div className={css.summary}>
        <p lang={inBuyersWords ? summary.lang : "en"}>{inBuyersWords ? summary.text : summary.text_en}</p>
        {inBuyersWords && <p lang="en" className={css.gloss}>{summary.text_en}</p>}
        {summary.audio_url && <ReadAloud url={summary.audio_url} t={t} />}
      </div>}
      {rest.length > 0 && <table className={css.rows}>
        <thead>
          <tr>
            <th scope="col">{t(found.length > 0 ? "ledger.others" : "ledger.called")}</th>
            <th scope="col"><span className="sr-only">{t("ledger.title")}</span></th>
            <th scope="col">{t("ledger.distance")}</th><th scope="col"><HowSure t={t} /></th>
          </tr>
        </thead>
        <tbody>{rest.slice(0, top).map((lead) => {
          const more = under?.(lead);
          return <Fragment key={lead.lead_id}><Row lead={lead} said={answerOf(state, lead)} t={t} />{more && <tr className={css.under}><td colSpan={4}>{more}</td></tr>}</Fragment>;
        })}</tbody>
      </table>}
      {!top && skipped.length > 0 && (
        <p className={css.skipped}>{t.count("ledger.notcalled", skipped.length, { shops: skipped.map((l) => shopName(l.shop, t.lang)).join(", ") })}</p>
      )}
      {children && <div className={css.after}>{children}</div>}
    </article>
  );
}

function Pick({ lead, over, lang, Name, children, t }: { lead: LeadView; over: boolean; lang: Speaks; Name: "h2" | "h5"; children?: ReactNode; t: Translate }) {
  const verdict = lead.verdict!;
  const { has_item, p_yes, price_inr, note } = verdict;
  return (
    <section className={css.pick} data-verdict={has_item} data-over={over || undefined}>
      <div className={css.ring}><VerdictRing seed={markSeed(lead.run, lead.shop.id)} live={false} verdict={verdict} over={over} /></div>
      <div className={css.who}>
        {/* Over the limit, it says that instead of "Has it", in amber: green is only for the shop to go to. */}
        {over ? <p className={css.answer}>{t("verdict.over")}</p> : <p className={css.answer}><Answer answer={has_item} lang={lang} t={t} /></p>}
        <Name className={css.shop}><ShopName shop={lead.shop} lang={t.lang} /></Name>
        <p>{lead.shop.place.name}</p>
        {note && <p lang="en">{note}</p>}
      </div>
      {price_inr !== undefined && <p className={css.price}>{rupees(price_inr)}</p>}
      {unpriced(verdict) && <p className={css.unpriced}>{t("verdict.unpriced")}</p>}
      <dl>
        {lead.road_km !== undefined && <div><dt>{t("ledger.distance")}</dt><dd>{roadKm(lead, t)}</dd></div>}
        {p_yes !== null && <div className={css.sure}><dt><HowSure t={t} /></dt><dd>{Math.round(sure(has_item, p_yes) * 100)}%</dd></div>}
      </dl>
      {children && <div className={css.play}>{children}</div>}
    </section>
  );
}

function Row({ lead, said, t }: { lead: LeadView; said: AnswerWord; t: Translate }) {
  const { has_item, p_yes, price_inr, note } = lead.verdict!;
  return (
    <tr data-verdict={has_item} data-over={said === "over" || undefined}>
      <th scope="row">
        <div className={css.entry}>
          <Mark small seed={markSeed(lead.run, lead.shop.id)} look={has_item} />
          <div>
            <p className={css.name}><ShopName shop={lead.shop} lang={t.lang} /></p>
            <p className={css.where}>{lead.shop.place.name}</p>
            {note && <p lang="en" className={css.where}>{note}</p>}
          </div>
        </div>
      </th>
      <td className={css.word}>{t(`verdict.${said}`)}{price_inr !== undefined && <span>{rupees(price_inr)}</span>}{unpriced(lead.verdict) && <small>{t("verdict.unpriced")}</small>}</td>
      <td data-label={t("ledger.distance")}>{roadKm(lead, t)}</td>
      <td className={css.sure}>
        <span className={css.label}><HowSure t={t} /></span>
        {p_yes === null ? <span className={css.unsure}>{t("ledger.notsure")}</span> : `${Math.round(sure(has_item, p_yes) * 100)}%`}</td>
    </tr>
  );
}

/** The heading, and what it means: 95% next to a "no" is not a 95% chance that they have it. */
function HowSure({ t }: { t: Translate }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className={css.hint}>
      <button
        type="button" aria-expanded={open} aria-describedby={id}
        onClick={() => setOpen(!open)} onBlur={() => setOpen(false)} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
      >
        {t("ledger.sure")}
      </button>
      <span role="tooltip" id={id}>{t("ledger.sureWhy")}</span>
    </span>
  );
}

/** `p_yes` is the chance they have it. On a "no" row, being sure means that chance is small. */
const sure = (answer: string, p: number) => (answer === "no" ? 1 - p : p);

function ReadAloud({ url, t }: { url: string; t: Translate }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [reading, setReading] = useState(false);
  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (reading) el.pause();
    else void el.play().catch(() => setReading(false));
  };
  return (
    <div className={css.read}>
      <Button look="plain" onClick={toggle}>
        {t(reading ? "ledger.stopReading" : "ledger.read")}
      </Button>
      <audio ref={audio} src={url} preload="none" onPlay={() => setReading(true)} onPause={() => setReading(false)} onEnded={() => setReading(false)} />
    </div>
  );
}
