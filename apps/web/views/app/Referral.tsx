"use client";

import { useId, useState } from "react";
import { Button } from "@/components/Button.tsx";
import type { Translate } from "@/lib/i18n/index.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import { answerRequest, type Answered, type Referral as Asked, type Said } from "@/lib/live/requests.ts";
import { StatusLink } from "./ShopRequest.tsx";
import css from "./Referral.module.css";

/**
 * A shopkeeper sent us to another shop: ring it? A yes can start a call immediately. The
 * place can be put right first, from the places offered or typed. The backend's words are shown as they are.
 */
export function ReferralCard({ asked, id, token, lang, onDone, send = answerRequest, farther = false, t }: {
  asked: Asked; id: string; token: string;
  /** The request's language: its message is in it, with English under it for anybody else. */
  lang: string;
  onDone(): void;
  send?: typeof answerRequest;
  farther?: boolean;
  t: Translate;
}) {
  const name = useId();
  const [fixing, setFixing] = useState(false);
  const [choice, setChoice] = useState<number | "typed" | null>(null);
  const [typed, setTyped] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [answered, setAnswered] = useState<Answered | null>(null);
  const candidates = asked.candidates ?? [];
  const unknown = !asked.place || asked.place.unlocated === true;
  const own = t.lang === lang.slice(0, 2);

  const say = async (said: Said) => {
    setSending(true);
    setProblem(null);
    try {
      setAnswered(await send(id, token, said));
      onDone();
    } catch (error) {
      const why = error instanceof ApiProblem ? error : null;
      // The backend says where it couldn't place the shop: choosing or typing it is the way on.
      if (why?.code === "needs_place") setFixing(true);
      setProblem(why?.said || t("ref.trouble"));
    } finally {
      setSending(false);
    }
  };
  const there: Said | null = choice === "typed" ? (typed.trim() ? { proposal_id: asked.proposal_id, accepted: true, place: typed.trim() } : null)
    : choice !== null ? { proposal_id: asked.proposal_id, accepted: true, choice } : null;

  if (answered) {
    const request = answered.request;
    return (
      <section className={css.card} data-answered="" role="status">
        <p className={css.kicker}>{t(farther ? "search.farther" : "ref.kicker")}</p>
        {!answered.accepted ? <p className={css.said}>{t("ref.no")}</p> : (
          <>
            {request?.message && <p className={css.said} lang="en">{request.message}</p>}
            {request?.status_url && <StatusLink url={request.status_url} t={t} />}
          </>
        )}
      </section>
    );
  }
  return (
    <section className={css.card} aria-labelledby={`${name}-ask`}>
      <i className={css.bar} aria-hidden="true" />
      <p className={css.kicker}>{t(farther ? "search.farther" : "ref.kicker")}</p>
      <h2 id={`${name}-ask`} lang={own || !asked.message_en ? lang.slice(0, 2) : "en"}>{own || !asked.message_en ? asked.message : asked.message_en}</h2>
      {!own && asked.message_en && asked.message_en !== asked.message && <p className={css.gloss} lang={lang.slice(0, 2)}>{asked.message}</p>}
      <p className={css.where}>
        {unknown ? t("ref.unknown") : <b>{asked.place!.name}</b>}
        {asked.heard && <span> {t("ref.heard", { heard: asked.heard })}</span>}
      </p>
      {!fixing ? (
        <div className={css.act}>
          <Button disabled={sending || unknown} onClick={() => void say({ proposal_id: asked.proposal_id, accepted: true })}>{t(farther ? "search.widen" : "ref.yes")}</Button>
          {!farther && <Button look="plain" disabled={sending} onClick={() => setFixing(true)}>{t("ref.fix")} <span aria-hidden="true">✎</span></Button>}
          <Button look="plain" disabled={sending} onClick={() => void say({ proposal_id: asked.proposal_id, accepted: false })}>{t("ref.decline")}</Button>
        </div>
      ) : (
        <fieldset className={css.fix}>
          <legend>{t("ref.which")}</legend>
          {candidates.map((c, i) => (
            <label key={`${c.name}-${i}`}>
              <input type="radio" name={name} checked={choice === i} onChange={() => setChoice(i)} />
              <span>{c.name}</span>
            </label>
          ))}
          <label>
            <input type="radio" name={name} checked={choice === "typed"} onChange={() => setChoice("typed")} />
            <span>{t("ref.typed")}</span>
          </label>
          {choice === "typed" && <input className={css.typed} aria-label={t("ref.typed")} maxLength={120} value={typed} autoFocus onChange={(e) => setTyped(e.target.value)} />}
          <div className={css.act}>
            <Button disabled={sending || !there} onClick={() => there && void say(there)}>{t("ref.there")}</Button>
            <Button look="plain" disabled={sending} onClick={() => { setFixing(false); setChoice(null); }}>{t("req.cancel")}</Button>
          </div>
        </fieldset>
      )}
      {problem && <p role="alert" className={css.problem}>{problem}</p>}
      <p className={css.still}>{t(farther ? "search.permission" : "ref.nobody")}</p>
    </section>
  );
}
