import type { CSSProperties } from "react";
import { LinkButton } from "@/components/Button.tsx";
import { Mark } from "@/components/Mark.tsx";
import { rupees, type Translate } from "@/lib/i18n/index.ts";
import { Label } from "./Label.tsx";
import css from "./Pricing.module.css";
import type from "./type.module.css";

/** Planned, not live: `price.planned` says so under the headline, and it stays there until something can be paid. */
const PLANS = [{ who: "you", inr: 99 }, { who: "business", inr: 2999 }, { who: "brand", inr: 12 }] as const;
const GETS = [1, 2, 3, 4] as const;

/** Three plans side by side. The page's thread runs along the top of them, and each lights up as the light gets to it: `lit` of them so far. */
export function Pricing({ lit, t }: { lit: number; t: Translate }) {
  return (
    <section className={css.pricing}>
      <Label n={5}>{t("price.label")}</Label>
      <h2 className={type.mega}>{t("price.title")}</h2>
      <p className={css.planned}>{t("price.planned")}</p>
      <ul data-way="plans" className={css.plans}>
        {PLANS.map(({ who, inr }, i) => {
          const on = i < lit;
          return (
            <li key={who} data-on={on || undefined}>
              <div className={css.mark} aria-hidden="true">{on && <i />}<Mark key={String(on)} seed={`plan-${who}`} look={on ? "live" : "empty"} draw /></div>
              <div><h3>{t(`price.${who}`)}</h3><p className={css.whom}>{t(`price.${who}.whom`)}</p></div>
              <p className={css.amount}><Amount text={rupees(inr)} /> <span>{t(`price.${who}.per`)}</span></p>
              <div className={css.act}>{who === "you" ? <LinkButton href="/try" look="main">{t("price.try")}</LinkButton> : <p>{t("price.soon")}</p>}</div>
              <ul className={css.gets}>{GETS.map((n) => <li key={n}>{t(`price.${who}.${n}`)}</li>)}</ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A price on number wheels. It always stands at the real price: when its plan lights up, each wheel goes round once and stops there again. */
function Amount({ text }: { text: string }) {
  return (
    <b>
      <span className="sr-only">{text}</span>
      <span className={css.wheels} aria-hidden="true">
        {[...text].map((c, i) => (/\d/.test(c)
          ? <span key={i} className={css.wheel}><span style={{ "--d": Number(c), "--i": i } as CSSProperties}>{Array.from({ length: 20 }, (_, k) => <span key={k}>{k % 10}</span>)}</span></span>
          : <span key={i} className={c === "," ? css.comma : undefined}>{c}</span>))}
      </span>
    </b>
  );
}
