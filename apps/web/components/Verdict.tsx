import type { HasItem, Shop, VerdictSet } from "@reachable/run";
import type { CSSProperties } from "react";
import { rupees, translator, type Translate, type UiLang } from "@/lib/i18n/index.ts";
import { Mark } from "./Mark.tsx";
import { ShopName } from "./ShopName.tsx";
import css from "./Verdict.module.css";

const CIRCLE = 2 * Math.PI * 1.2;

/** The shop's window. During the call it holds the mark; at the verdict, Prism's probability fills the ring. */
export function VerdictRing({ seed, live, verdict }: { seed: string; live: boolean; verdict: VerdictSet | null }) {
  const p = verdict?.p_yes ?? null;
  return (
    <div className={css.ring} data-verdict={verdict?.has_item}>
      <svg viewBox="-1.26 -1.26 2.52 2.52" aria-hidden="true">
        <circle r="1.2" className={css.track} />
        {p !== null && (
          <circle r="1.2" className={css.fill} transform="rotate(-90)" strokeDasharray={CIRCLE} style={{ "--rest": CIRCLE * (1 - p), "--full": CIRCLE } as CSSProperties} />
        )}
      </svg>
      <div className={css.inside}>
        <Mark seed={seed} look={verdict?.has_item ?? (live ? "live" : "empty")} draw={!verdict || verdict.has_item === "unknown"} />
      </div>
    </div>
  );
}

/** The ring's answer, pressed onto a slip of ledger paper. */
export function VerdictSlip({ seed, shop, verdict, lang, t }: { seed: string; shop: Shop; verdict: VerdictSet; lang: UiLang; t: Translate }) {
  return (
    <div className={css.slip}>
      <Stamp seed={seed} answer={verdict.has_item} price={verdict.price_inr} lang={lang} t={t} />
      <div className={css.lines}>
        <p className={css.shop}><ShopName shop={shop} lang={t.lang} /></p>
        {verdict.note && <p lang="en">{verdict.note}</p>}
      </div>
    </div>
  );
}

/** Cut in the language of the call (`lang`), with a small line for a reader of another one. */
export function Stamp({ seed, answer, price, lang, t }: { seed: string; answer: HasItem; price?: number | undefined; lang: UiLang; t: Translate }) {
  return (
    <div className={css.stamp} data-verdict={answer}>
      <div className={css.stampMark}><Mark seed={seed} look={answer} /></div>
      <p>
        <strong lang={lang}>{translator(lang)(`verdict.${answer}`)}</strong>
        {lang !== t.lang && <small>{t(`verdict.${answer}`)}</small>}
        {price !== undefined && <span>{rupees(price)}</span>}
      </p>
    </div>
  );
}
