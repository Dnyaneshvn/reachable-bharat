"use client";

import { useEffect, useState } from "react";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { Logo } from "@/components/Logo.tsx";
import { rupees, translator, type Translate } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import { answerRealSearch, readRealSearch, type RealSearch, type SearchCall } from "@/lib/live/real-search.ts";
import { tokenOf, type Said } from "@/lib/live/requests.ts";
import { ReferralCard } from "./app/Referral.tsx";
import css from "./RequestView.module.css";

export function RealSearchView({ id }: { id: string }) {
  const [lang, setLang] = useLang();
  const t = translator(lang);
  const [token, setToken] = useState<string | null>();
  useEffect(() => {
    const read = () => setToken(tokenOf(location.hash));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return <main className={css.page}>
    <header className={css.top}><Logo name={t("brand")} /><LangSwitch setLang={setLang} t={t} /></header>
    <section className={css.sheet}>
      {token ? <Live key={token} id={id} token={token} t={t} /> :
        <p className={css.say}>{t(token === null ? "rs.nokey" : "rs.loading")}</p>}
    </section>
  </main>;
}

function Live({ id, token, t }: { id: string; token: string; t: Translate }) {
  const [search, setSearch] = useState<RealSearch | null>(null);
  const [error, setError] = useState<"rs.offline" | "rs.gone" | null>(null);
  const [busy, setBusy] = useState(false);
  const finished = search?.status === "done" || search?.status === "stopped";
  // An answer returns a fresh snapshot. Ignore any older poll still in flight.
  useEffect(() => {
    if (busy || finished) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await readRealSearch(id, token);
        if (!current) return;
        setSearch(result);
        setError(null);
        if (result.status === "done" || result.status === "stopped") return;
      } catch (e) {
        if (!current) return;
        if (e instanceof ApiProblem && e.code === "not_found") return setError("rs.gone");
        setError("rs.offline");
      }
      timer = setTimeout(poll, 5000);
    };
    void poll();
    return () => { current = false; clearTimeout(timer); };
  }, [id, token, busy, finished]);

  const answer = async (_id: string, _token: string, said: Said) => {
    setBusy(true);
    try {
      setSearch(await answerRealSearch(id, token, said));
      setError(null);
      return { accepted: said.accepted };
    } finally { setBusy(false); }
  };

  if (!search || error === "rs.gone") return <p role="status" className={css.say}>{t(error ?? "rs.loading")}</p>;
  return <>
    {error && <p role="status">{t(error)}</p>}
    <SearchRecord search={search} t={t}>
      {search.status === "asking" && search.questions.map(question =>
        <fieldset key={question.proposal_id} disabled={busy} className={css.question}>
          <ReferralCard asked={question} farther={question.kind === "farther"} id={id} token={token}
            lang={search.language} send={answer} onDone={() => {}} t={t} />
        </fieldset>)}
    </SearchRecord>
  </>;
}

function distance(km: number | null, t: Translate) {
  return km == null ? "" : " · " + t("km.about", { km: Number(km.toFixed(1)) });
}

function outcome(row: SearchCall, t: Translate) {
  if (row.status === "calling") return t("rs.step.calling");
  if (!row.reached) return t("rs.step.failed");
  if (row.has_item === "yes" && row.price_inr != null) return t("outcome.price", { price: rupees(row.price_inr) });
  return t(`outcome.${row.has_item}`);
}

const stops: Partial<Record<string, Parameters<Translate>[0]>> = {
  search_cap: "search.cap", invite_cap: "search.day", daily_cap: "search.global",
  invite_off: "join.invalid", real_calls_off: "search.off", not_configured: "search.off",
};

export function SearchRecord({ search: s, t, children }: { search: RealSearch; t: Translate; children?: React.ReactNode }) {
  const deal = s.deal?.reached && s.deal.has_item === "yes" && (s.budget_inr == null ||
    (s.deal.price_inr != null && s.deal.price_inr <= s.budget_inr)) ? s.deal : null;
  const best = deal ?? s.best_over;
  const reason = stops[s.reason ?? ""] ?? "search.stopped";
  return <>
    <div aria-live="polite">
      <p className={css.progress}>{t("search.count", { count: s.calls.length, limit: s.limit })}</p>
      <h1 className={css.item}>{s.item}{s.budget_inr != null && <span> · {t("brief.budget", { price: rupees(s.budget_inr) })}</span>}</h1>
      <p className={css.from}>{s.place}</p>
      {s.status === "stopped" && <p className={css.say}>{t(reason)}</p>}
      {best ? <div className={css.best}>
        <p className={css.kicker}>{t(deal ? "search.deal" : "search.over")}</p>
        <h2 className={css.line} data-end={deal ? "found" : "over"}>{best.shop}{best.price_inr != null && " · " + rupees(best.price_inr)}</h2>
        <p className={css.from}>{s.place}{distance(best.road_km, t)}</p>
      </div> : s.status === "done" && <p className={css.say}>{t("search.none")}</p>}
    </div>
    {children}
    <ol className={css.calls} aria-label={t("rs.call")} aria-live="polite">
      {s.calls.map((row, i) => <li key={row.request_id} data-live={row.status === "calling"}>
        <span className={css.number}>{i + 1}</span>
        <div>
          <h2>{row.shop}<span className={css.from}>{distance(row.road_km, t)}</span></h2>
          <p>{outcome(row, t)}</p>
          {row.line && <p className={css.detail} lang={s.language}>{row.line}</p>}
          {row.transcript.length > 0 && <details>
            <summary>{t("search.words")}</summary>
            <ol className={css.turns}>{row.transcript.map((turn, j) => <li key={j} data-speaker={turn.speaker}>
              <b>{t(`speaker.${turn.speaker}`)}</b><span lang={s.language}>{turn.text}</span>
            </li>)}</ol>
          </details>}
        </div>
      </li>)}
    </ol>
    {s.skipped.length > 0 && <section className={css.skips}>
      <h2>{t("search.skipped")}</h2>
      {s.skipped.map((row, i) => <p key={i}>{row.shop}{distance(row.road_km, t)}<br /><span lang="en">{row.reason}</span></p>)}
    </section>}
    <p className={css.keep}>{t("search.keep")}</p>
  </>;
}
