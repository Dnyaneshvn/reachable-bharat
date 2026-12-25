import type { RunState } from "@reachable/run";
import { rupees, townName, type Translate } from "@/lib/i18n/index.ts";
import css from "./BriefCard.module.css";

/** What the buyer asked for, before the first call goes out. */
export function BriefCard({ state, t }: { state: RunState; t: Translate }) {
  const { brief } = state;
  if (!brief) return null;
  const english = t.lang === "en" && brief.item_en;
  const { area } = brief;
  return (
    <section className={css.brief}>
      <p className={css.kicker}>{t("brief.title")}</p>
      <h1 lang={english ? "en" : undefined}>{english || brief.item}</h1>
      <ul>
        {brief.must_have.map((m) => <li key={m}>{m}</li>)}
        {brief.budget_inr !== undefined && <li>{t("brief.budget", { price: rupees(brief.budget_inr) })}</li>}
        <li>{t("brief.area", { km: area.radius_km, place: townName(area.name, t.lang) })}</li>
      </ul>
      <p className={css.kicker}>{t(`brief.source.${brief.source}`)}</p>
      <p className={css.count}>{state.leads.length > 0 && t.count("brief.shops", state.leads.length)}</p>
    </section>
  );
}
