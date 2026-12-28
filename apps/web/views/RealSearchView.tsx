"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { initialState } from "@reachable/run";
import { MapCredit, TownView } from "@/components/TownView.tsx";
import { useArea } from "@/lib/app/use-place.ts";
import { townAt } from "@/lib/map/towns.ts";
import { realModel, verdict } from "@/scene/real.ts";
import { browseShot } from "./shots.ts";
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
  return <main className={css.searchPage}>
    <header className={css.top}><Logo name={t("brand")} /><LangSwitch setLang={setLang} t={t} /></header>
    {token ? <Live key={token} id={id} token={token} t={t} /> :
      <p className={css.sheet}>{t(token === null ? "rs.nokey" : "rs.loading")}</p>}
  </main>;
}

const empty = initialState();
const frame = browseShot(Infinity);

function SearchMap({ search, origin, t }: { search: RealSearch; origin: { lat: number; lng: number }; t: Translate }) {
  const model = useMemo(() => realModel(search) ?? undefined, [search]);
  const mapped = townAt(origin);
  const around = useArea(mapped ? undefined : origin);
  const map = around.status === "ready" ? around.area.map : null;
  return <section className={css.map}>
    <TownView state={empty} real={model} speaking={null} frame={frame} still={false} hero picture="work"
      sky={{ home: { ...origin, name: search.place }, up: false, fly: false, covered: null }}
      area={{ id: map ? search.id : "loading", map }} t={t} />
    <MapCredit className={css.credit} night={false} buildings={!!mapped} />
  </section>;
}

function Live({ id, token, t }: { id: string; token: string; t: Translate }) {
  const [search, setSearch] = useState<RealSearch | null>(null);
  const [error, setError] = useState<"rs.offline" | "rs.gone" | null>(null);
  const [busy, setBusy] = useState(false);
  const polling = !search || search.status === "calling";
  // An answer returns a fresh snapshot. Ignore any older poll still in flight.
  useEffect(() => {
    if (busy || !polling) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await readRealSearch(id, token);
        if (!current) return;
        setSearch(result);
        setError(null);
        if (result.status !== "calling") return;
      } catch (e) {
        if (!current) return;
        if (e instanceof ApiProblem && e.code === "not_found") return setError("rs.gone");
        setError("rs.offline");
      }
      timer = setTimeout(poll, 5000);
    };
    void poll();
    return () => { current = false; clearTimeout(timer); };
  }, [id, token, busy, polling]);

  const answer = async (_id: string, _token: string, said: Said) => {
    setBusy(true);
    try {
      setSearch(await answerRealSearch(id, token, said));
      setError(null);
      return { accepted: said.accepted };
    } finally { setBusy(false); }
  };

  if (!search || error === "rs.gone") return <p role="status" className={css.sheet}>{t(error ?? "rs.loading")}</p>;
  return <div className={css.workspace}>
    {search.origin && <SearchMap search={search} origin={search.origin} t={t} />}
    <section className={css.record}>
      {error && <p role="status">{t(error)}</p>}
      <SearchRecord search={search} t={t}>
        {search.status === "asking" && search.questions.map(question =>
          <fieldset key={question.proposal_id} disabled={busy} className={css.question}>
            <ReferralCard asked={question} farther={question.kind === "farther"} id={id} token={token}
              lang={search.language} send={answer} onDone={() => {}} t={t} />
          </fieldset>)}
      </SearchRecord>
      <Link className={css.again} href="/app?mode=real">{t("app.again")}</Link>
    </section>
  </div>;
}

function CallSummary({ row, language, t }: { row: SearchCall; language: string; t: Translate }) {
  const last = row.transcript.findLast(turn => turn.speaker === "shop");
  const words = last?.text || row.line;
  const english = last?.text_en || row.line_en;
  const showEnglish = words && !language.startsWith("en") && t.lang !== "en" && !english;
  return <>
    {words && <p className={css.detail} lang={language}>{words}</p>}
    {english && english !== words && <p className={css.detail} lang="en">{english}</p>}
    {row.line && row.line !== words && <p className={css.detail} lang={language}>{row.line}</p>}
    <p>{outcome(row, t)}</p>
    {showEnglish && <p className={css.detail} lang="en">{outcome(row, translator("en"))}</p>}
  </>;
}

function distance(km: number | null, t: Translate) {
  return km == null ? "" : " · " + t("km.about", { km: Number(km.toFixed(1)) });
}

function outcome(row: SearchCall, t: Translate) {
  if (row.status === "connected" || (row.status === "calling" && row.reached)) return t("status.connected");
  if (row.status === "calling") return t("rs.step.calling");
  if (!row.reached || row.status === "failed") return t("rs.noanswer");
  if (row.has_item === "yes" && row.price_inr != null) return t("outcome.price", { price: rupees(row.price_inr) });
  return t(`outcome.${row.has_item}`);
}

const stops: Partial<Record<string, Parameters<Translate>[0]>> = {
  no_numbers: "search.empty", search_cap: "search.cap", invite_cap: "search.day", daily_cap: "search.global",
  invite_off: "join.invalid", real_calls_off: "search.off", not_configured: "search.off",
  none_farther: "search.farther_none",
};

export function SearchRecord({ search: s, t, children }: { search: RealSearch; t: Translate; children?: React.ReactNode }) {
  const deal = s.deal && verdict(s.deal, s.budget_inr).state === "yes" ? s.deal : null;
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
      {s.calls.map((row, i) => <li key={row.request_id} data-live={row.status === "calling" || row.status === "connected"}>
        <span className={css.number}>{i + 1}</span>
        <div>
          <h2>{row.shop}<span className={css.from}>{distance(row.road_km, t)}</span></h2>
          <CallSummary row={row} language={s.language} t={t} />
          {row.transcript.length > 0 && <details>
            <summary>{t("search.words")}</summary>
            <ol className={css.turns}>{row.transcript.map((turn, j) => <li key={j} data-speaker={turn.speaker}>
              <b>{t(`speaker.${turn.speaker}`)}</b><span lang={s.language}>{turn.text}{turn.text_en && turn.text_en !== turn.text && <small lang="en">{turn.text_en}</small>}</span>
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
