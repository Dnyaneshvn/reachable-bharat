import { leads, openProposal, type RunState } from "@reachable/run";
import { useEffect, useRef, type ReactNode } from "react";
import { townName, type Translate } from "@/lib/i18n/index.ts";
import { question } from "@/lib/run/ask.ts";
import { markSeed } from "@/scene/model.ts";
import { Button } from "./Button.tsx";
import css from "./ConsentCard.module.css";
import { Mark } from "./Mark.tsx";
import { ShopName } from "./ShopName.tsx";
import { answerOf } from "@/lib/run/outcome.ts";

interface Props {
  state: RunState;
  answer(accepted: boolean): void;
  /** What the recorded buyer said. Leave out in a live run. */
  recorded?: boolean | null | undefined;
  /** Shown as an example: it asks for no focus, and this takes the place of the answers. */
  instead?: ReactNode;
  t: Translate;
}

/**
 * The question the search stops for, drawn as the way it would go: the town that was tried, shop by shop, a road that
 * stops at a bar, and the next town, unlit.
 */
export function ConsentCard({ state, answer, recorded = null, instead, t }: Props) {
  const open = openProposal(state);
  const card = useRef<HTMLDivElement>(null);
  const asking = open?.proposal_id;
  // Focus lands on the question, not on an answer: Enter must never widen a search by accident.
  const example = Boolean(instead);
  useEffect(() => { if (asking && !example) card.current?.focus({ preventScroll: true }); }, [asking, example]);
  if (!open) return null;

  const to = open.to_area && townName(open.to_area.name, t.lang);

  const { mine, english, buyer } = question(state, open, t.lang);
  // An example is shown as the buyer would get it. Whoever has to answer reads their own language first.
  const main = example ? { text: open.message, lang: buyer } : { text: mine, lang: t.lang };
  const under = example ? mine : english;
  const from = townName(state.brief?.area.name ?? "", t.lang);
  return (
    <div ref={card} className={css.card} data-example={example || undefined} {...(!example && { role: "dialog", "aria-labelledby": "gate-ask", tabIndex: -1 })}>
      <div className={css.way}>
        <p className={css.town}>{from}</p>
        <ul>
          {leads(state).filter((l) => l.verdict).map((l) => (
            <li key={l.lead_id} data-verdict={l.verdict!.has_item}>
              <Mark small seed={markSeed(l.run, l.shop.id)} look={l.verdict!.has_item} />
              <p><ShopName shop={l.shop} lang={t.lang} /></p>
              <p>{t(`verdict.${answerOf(state, l)}`)}</p>
            </li>
          ))}
        </ul>
        {to && <>
          <i className={css.road} aria-hidden="true" />
          <p className={css.town} data-ahead="">{to}{open.new_leads !== undefined && <span>{t.count("gate.next", open.new_leads)}</span>}</p>
        </>}
      </div>
      {example ? <h4 lang={main.lang} className={css.question}>{main.text}</h4> : <h1 id="gate-ask" className={css.question}>{main.text}</h1>}
      {under !== main.text && <p lang={example ? t.lang : "en"} className={css.gloss}>{under}</p>}
      {instead ? <div className={css.answers}>{instead}</div> : <><div className={css.answers}>
        <Button disabled={recorded === false} onClick={() => answer(true)}>{to ? t("gate.accept", { to }) : t("gate.go")}</Button>
        <Button look={recorded === false ? "main" : "plain"} onClick={() => answer(false)}>{t("gate.decline")}</Button>
      </div>
      <p className={css.nothing}>
        {t("gate.nothing")}{recorded !== null && ` ${t(recorded ? "gate.recorded.yes" : "gate.recorded.no")}`}
      </p></>}
    </div>
  );
}
