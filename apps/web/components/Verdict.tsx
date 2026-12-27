import type { HasItem, Shop, VerdictSet } from "@reachable/run";
import type { CSSProperties } from "react";
import { rupees, verdictIn, type Translate } from "@/lib/i18n/index.ts";
import type { Speaks } from "@/lib/speaks/index.ts";
import { unpriced } from "@/lib/run/outcome.ts";
import { Mark } from "./Mark.tsx";
import { ShopName } from "./ShopName.tsx";
import css from "./Verdict.module.css";

const CIRCLE = 2 * Math.PI * 1.2;

/** The shop's window. During the call it holds the mark; at the verdict, Prism's probability fills the ring. */
export function VerdictRing({ seed, live, verdict, over = false }: { seed: string; live: boolean; verdict: VerdictSet | null; over?: boolean }) {
  const p = verdict?.p_yes ?? null;
  return (
    <div className={css.ring} data-verdict={verdict?.has_item} data-over={over || undefined}>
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

/** How a call came out, in one line: the shop's answer in its own language, and the price. */
export function VerdictSlip({ seed, shop, verdict, reached = false, lang, t }: { seed: string; shop: Shop; verdict: VerdictSet; reached?: boolean | undefined; lang: Speaks; t: Translate }) {
  const { has_item, price_inr, note } = verdict;
  return (
    <div className={css.slip} data-verdict={has_item}>
      <div className={css.sign}><Mark seed={seed} look={has_item} /></div>
      <div className={css.lines}>
        <p className={css.answer}><Answer answer={has_item === "unknown" && reached ? "unsaid" : has_item} lang={lang} t={t} /></p>
        <p className={css.shop}><ShopName shop={shop} lang={t.lang} /></p>
        {note && <p lang="en" className={css.note}>{note}</p>}
      </div>
      {price_inr !== undefined && <p className={css.price}>{rupees(price_inr)}</p>}
      {unpriced(verdict) && <p className={css.unpriced}>{t("verdict.unpriced")}</p>}
    </div>
  );
}

/** In the language of the call, with a small word for a reader of another one. */
export function Answer({ answer, lang, t }: { answer: HasItem | "unsaid"; lang: Speaks; t: Translate }) {
  return <><span lang={lang}>{verdictIn(answer, lang)}</span>{lang !== t.lang && <small>{t(`verdict.${answer}`)}</small>}</>;
}
