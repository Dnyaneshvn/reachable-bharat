import { coverage, leads, openProposal, type RunState } from "@reachable/run";
import { useEffect, useRef, type ReactNode } from "react";
import { townName, translator, type Translate, type UiLang } from "@/lib/i18n/index.ts";
import { markSeed } from "@/scene/model.ts";
import { Button } from "./Button.tsx";
import css from "./ConsentCard.module.css";
import { Mark } from "./Mark.tsx";
import { ShopName } from "./ShopName.tsx";

interface Props {
  state: RunState;
  answer(accepted: boolean): void;
  /** What the recorded buyer said. Leave out in a live run. */
  recorded?: boolean | null | undefined;
  /** Shown as an example: it asks for no focus, and this takes the place of the answers. */
  instead?: ReactNode;
  t: Translate;
}

/** The question the search stops for. The only thing on screen that still asks for attention. */
export function ConsentCard({ state, answer, recorded = null, instead, t }: Props) {
  const open = openProposal(state);
  const card = useRef<HTMLDivElement>(null);
  const asking = open?.proposal_id;
  // Focus lands on the question, not on an answer: Enter must never widen a search by accident.
  const example = Boolean(instead);
  useEffect(() => { if (asking && !example) card.current?.focus({ preventScroll: true }); }, [asking, example]);
  if (!open) return null;

  const to = open.to_area && townName(open.to_area.name, t.lang);

  /** The same question from the facts in the run, for readers who don't read the buyer's language. */
  const ask = (l: UiLang) => {
    if (!open.to_area) return open.message;
    const say = translator(l);
    const from = townName(state.brief?.area.name ?? "", l);
    const { tried, reached } = coverage(state);
    return [
      reached > 0 && say.count("gate.no", reached, { from }),
      tried > reached && say.count("gate.unreached", tried - reached),
      say.count("gate.ask", open.new_leads ?? 0, { to: townName(open.to_area.name, l) }),
    ].filter(Boolean).join(" ");
  };
  const buyer = state.started?.buyer_lang.slice(0, 2);
  const english = open.message_en ?? ask("en");
  const main = t.lang === buyer ? open.message : t.lang === "en" ? english : ask(t.lang);
  return (
    <div ref={card} className={css.card} {...(!example && { role: "dialog", "aria-labelledby": "gate-ask", tabIndex: -1 })}>
      <ul className={css.tried}>
        {leads(state).filter((l) => l.verdict).map((l) => (
          <li key={l.lead_id}>
            <div><Mark small seed={markSeed(l.run, l.shop.id)} look={l.verdict!.has_item} /></div>
            <p><ShopName shop={l.shop} lang={t.lang} /></p>
            <p>{t(`verdict.${l.verdict!.has_item}`)}</p>
          </li>
        ))}
      </ul>
      {example ? <h4 className={css.question}>{main}</h4> : <h1 id="gate-ask" className={css.question}>{main}</h1>}
      {t.lang !== "en" && <p lang="en" className={css.gloss}>{english}</p>}
      {instead ? <div className={css.answers}>{instead}</div> : <><div className={css.answers}>
        <Button on="paper" disabled={recorded === false} onClick={() => answer(true)}>{to ? t("gate.accept", { to }) : t("gate.go")}</Button>
        <Button on="paper" look={recorded === false ? "main" : "plain"} onClick={() => answer(false)}>{t("gate.decline")}</Button>
      </div>
      <p className={css.nothing}>
        {t("gate.nothing")}{recorded !== null && ` ${t(recorded ? "gate.recorded.yes" : "gate.recorded.no")}`}
      </p></>}
    </div>
  );
}
