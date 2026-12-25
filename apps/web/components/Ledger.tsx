"use client";

import { ranked, type LeadView, type RunState } from "@reachable/run";
import { useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { runLang, shopName, townName, type Translate, type UiLang } from "@/lib/i18n/index.ts";
import { markSeed } from "@/scene/model.ts";
import { Button } from "./Button.tsx";
import css from "./Ledger.module.css";
import { ShopName } from "./ShopName.tsx";
import { Stamp } from "./Verdict.tsx";

/**
 * The answer, written up as a page of the shop ledger. `children` goes under the page's last line.
 * `top` shows only the first rows and no summary: a corner of the page, for the landing.
 */
export function Ledger({ state, t, top, children }: { state: RunState; t: Translate; top?: number; children?: ReactNode }) {
  const { summary, brief, started } = state;
  if (!summary) return null;
  const all = ranked(state);
  const picks = new Set(summary.picks.map((p) => p.lead_id));
  const called = all.filter((l) => l.verdict);
  const skipped = all.filter((l) => !l.verdict);
  const date = new Date(started?.at ?? summary.at).toLocaleDateString(`${t.lang}-IN-u-nu-latn`, { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const Title = top ? "h4" : "h1";
  const inBuyersWords = t.lang !== "en";
  return (
    <article className={css.page} data-top={top ? "" : undefined} aria-labelledby="ledger-title">
      <header className={css.head}>
        <p>{t("ledger.title")}</p>
        <p>{townName(brief?.area.name ?? "", t.lang)}, {date}</p>
      </header>
      <Title id="ledger-title" className={css.title}>{t.lang === "en" ? brief?.item_en ?? brief?.item : brief?.item}</Title>
      {!top && <div className={css.summary}>
        <p lang={inBuyersWords ? summary.lang : "en"}>{inBuyersWords ? summary.text : summary.text_en}</p>
        {inBuyersWords && <p lang="en" className={css.gloss}>{summary.text_en}</p>}
      </div>}
      {!top && <ReadAloud url={summary.audio_url} t={t} />}
      <table className={css.rows}>
        <thead>
          <tr><th scope="col">{t("ledger.shop")}</th><th scope="col">{t("ledger.distance")}</th><th scope="col"><HowSure t={t} /></th></tr>
        </thead>
        <tbody>
          {called.slice(0, top).map((lead, i) => <Row key={lead.lead_id} lead={lead} lang={runLang(state)} picked={picks.has(lead.lead_id)} i={i} t={t} />)}
        </tbody>
      </table>
      {!top && skipped.length > 0 && (
        <p className={css.skipped}>{t.count("ledger.notcalled", skipped.length, { shops: skipped.map((l) => shopName(l.shop, t.lang)).join(", ") })}</p>
      )}
      {children}
    </article>
  );
}

function Row({ lead, lang, picked, i, t }: { lead: LeadView; lang: UiLang; picked: boolean; i: number; t: Translate }) {
  const verdict = lead.verdict!;
  const { has_item, p_yes, price_inr, note } = verdict;
  return (
    <tr data-picked={picked || undefined} style={{ "--i": i } as CSSProperties}>
      <th scope="row">
        <div className={css.entry}>
          <div className={css.stamp}><Stamp seed={markSeed(lead.run, lead.shop.id)} answer={has_item} price={price_inr} lang={lang} t={t} /></div>
          <div>
            <p className={css.shop}><ShopName shop={lead.shop} lang={t.lang} /></p>
            <p className={css.where}>{lead.shop.place.name}</p>
            {note && <p lang="en" className={css.where}>{note}</p>}
          </div>
        </div>
      </th>
      <td data-label={t("ledger.distance")}>{lead.road_km === undefined ? "" : `${lead.road_km} km`}</td>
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

function ReadAloud({ url, t }: { url: string | undefined; t: Translate }) {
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
      <Button on="paper" look="plain" disabled={!url} onClick={toggle} aria-describedby={url ? undefined : "no-audio"}>
        {t(reading ? "ledger.stopReading" : "ledger.read")}
      </Button>
      {url
        ? <audio ref={audio} src={url} preload="none" onPlay={() => setReading(true)} onPause={() => setReading(false)} onEnded={() => setReading(false)} />
        : <p id="no-audio">{t("ledger.noaudio")}</p>}
    </div>
  );
}
