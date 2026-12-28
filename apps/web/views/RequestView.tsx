"use client";

import { reduceAll, type RunEvent } from "@reachable/run";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { Logo } from "@/components/Logo.tsx";
import { endOfRequest, settled, stepOf, STEPS, whyWaiting } from "@/lib/app/request.ts";
import { useShown } from "@/lib/app/shown.ts";
import { rupees, translator, type Translate } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import { requestStatus, tokenOf, type RequestStatus } from "@/lib/live/requests.ts";
import { ReferralCard } from "./app/Referral.tsx";
import { RunPage, type Run } from "./app/RunPage.tsx";
import css from "./RequestView.module.css";

const LOOK_MS = 5000;

/** `/request/{id}#t=<token>`: how a request for a real call is going. The token is read here and sent in a header. */
export function RequestView({ id }: { id: string }) {
  const [lang, setLang] = useLang();
  const t = useMemo(() => translator(lang), [lang]);
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [found, setFound] = useState<RequestStatus | null>(null);
  const [trouble, setTrouble] = useState<"gone" | "offline" | null>(null);

  useEffect(() => {
    const read = () => setToken(tokenOf(location.hash));
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);

  useEffect(() => {
    if (!token) return;
    let on = true;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      try {
        const now = await requestStatus(id, token);
        if (!on) return;
        setFound(now);
        setTrouble(null);
        if (!settled(now.status)) timer = setTimeout(look, LOOK_MS);
      } catch (error) {
        if (!on) return;
        const gone = error instanceof ApiProblem && error.code === "not_found";
        setTrouble(gone ? "gone" : "offline");
        if (!gone) timer = setTimeout(look, LOOK_MS * 2);
      }
    };
    void look();
    return () => { on = false; clearTimeout(timer); };
  }, [id, token]);

  return (
    <main className={css.page}>
      <header className={css.top}>
        <Link href="/" aria-label={t("nav.home")}><Logo name={t("brand")} /></Link>
        <LangSwitch setLang={setLang} t={t} />
      </header>
      <section className={css.sheet} aria-live="polite">
        <p className={css.kicker}>{t("rs.title")}</p>
        {token === null ? <p className={css.say}>{t("rs.nokey")}</p>
          : trouble === "gone" ? <p className={css.say}>{t("rs.gone")}</p>
          : !found ? <p className={css.say}>{trouble ? t("rs.offline") : t("rs.loading")}</p>
          : <Request found={found} answer={{ id, token: token!, onDone() {} }} t={t} />}
      </section>
    </main>
  );
}

export function Request({ found, answer, t }: { found: RequestStatus; answer?: { id: string; token: string; onDone(): void } | undefined; t: Translate }) {
  const { reached, end } = stepOf(found.status);
  const why = found.status === "waiting" ? whyWaiting(found.message) : null;
  return (
    <>
      <h1 className={css.item}>
        {found.item}
        {found.budget_inr !== null && <span> · {t("brief.budget", { price: rupees(found.budget_inr) })}</span>}
      </h1>
      <p className={css.shop}>{[found.shop.name, found.shop.address].filter(Boolean).join(", ")}</p>
      <p className={css.from}>{t("rs.from", { place: found.place })}</p>
      <ol className={css.steps} aria-label={t("rs.steps")}>
        {STEPS.map((step, i) => {
          const word = end === "declined" && i === 0 ? t("rs.step.declined") : end === "failed" && i === 3 ? t("rs.step.failed") : t(`rs.step.${step}`);
          const at = end === "declined" ? (i === 0 ? "end" : "never")
            : end === "failed" ? (i < 3 ? "past" : "end")
            : i < reached || found.status === "done" ? "past" : i === reached ? "now" : "next";
          return <li key={step} data-at={at} aria-current={at === "now" || undefined}>{word}</li>;
        })}
      </ol>
      <p className={css.say}>
        {found.status === "waiting" ? (why ? t(why) : found.message) : t(`rs.say.${found.status}`)}
      </p>
      {found.result && <Done found={found} t={t} />}
      {/* Not looked up again once answered: the new request's link is shown once, on the card that asked. */}
      {answer && found.referrals?.map((r) => <ReferralCard key={r.proposal_id} asked={r} id={answer.id} token={answer.token} lang={found.language} onDone={answer.onDone} t={t} />)}
      <p className={css.keep}>{t("rs.keep", { date: new Date(found.expires_at).toLocaleDateString(t.lang === "en" ? "en-IN" : `${t.lang}-IN`, { day: "numeric", month: "long", numberingSystem: "latn" }) })}</p>
    </>
  );
}

/**
 * The call's result. With the run's own events it is a search's result, shown by the same page as a search. Without them
 * (the status gives only the line and the words), the line and the words.
 */
function Done({ found, t }: { found: RequestStatus & { events?: readonly RunEvent[] }; t: Translate }) {
  const shown = useShown("live");
  const state = useMemo(() => (found.events?.length ? reduceAll(found.events) : null), [found.events]);
  if (state) {
    const run: Run = {
      state, clock: { now: () => Date.parse(state.ended?.at ?? state.events.at(-1)!.at), speed: 1 }, playing: false, shown, begin() {}, begun: true,
      answer() {}, answering: false, recorded: null,
    };
    const honest = t("rs.honest");
    return <div className={css.run}><RunPage run={run} stage="result" honest={{ plan: honest, live: honest, result: honest }} onChange={() => {}} onAgain={() => { location.href = "/app"; }} t={t} /></div>;
  }
  const result = found.result!;
  const end = endOfRequest(found);
  return (
    <div className={css.done}>
      <p className={css.line} data-end={end} lang={result.lang.slice(0, 2)}>{result.line}</p>
      {end === "over" && <p className={css.say}>{t("rs.over", { price: rupees(found.budget_inr!) })}</p>}
      {result.transcript.length > 0 && (
        <ol className={css.turns} lang={result.lang.slice(0, 2)} aria-label={t("rs.call")}>
          {result.transcript.map((turn, i) => (
            <li key={i} data-speaker={turn.speaker}><b>{t(`speaker.${turn.speaker}`)}</b><span>{turn.text}</span></li>
          ))}
        </ol>
      )}
      <p className={css.honest}>{t("rs.honest")}</p>
    </div>
  );
}
