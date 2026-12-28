"use client";

import { openProposal, reduceAll, type RunEvent } from "@reachable/run";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/Button.tsx";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { Logo } from "@/components/Logo.tsx";
import { refusalOf, whyWaiting, type Refusal } from "@/lib/app/request.ts";
import { stageOf } from "@/lib/app/rows.ts";
import { useShown } from "@/lib/app/shown.ts";
import { rupees, translator, type Translate } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { ApiProblem, runEvents } from "@/lib/live/api.ts";
import { answerReferral, approve, decline, stopShop, waitingList, type Waiting } from "@/lib/live/requests.ts";
import { LiveClock } from "@/lib/run/clock.ts";
import { RunPage, type Run } from "./app/RunPage.tsx";
import { OwnerInvites } from "./OwnerInvites.tsx";
import css from "./OwnerView.module.css";

/** In this tab only, until it closes: sessionStorage, never a URL. */
export const OWNER_KEY = "reachable.owner";
const LOOK_MS = 1500;

const readKey = () => {
  try { return sessionStorage.getItem(OWNER_KEY) ?? ""; } catch { return ""; }
};
const keepKey = (key: string | null) => {
  try { if (key) sessionStorage.setItem(OWNER_KEY, key); else sessionStorage.removeItem(OWNER_KEY); } catch { /* lasts as long as the page */ }
};
const refusal = (error: unknown): Refusal => (error instanceof ApiProblem ? refusalOf(error.code || (error.kind === "cap" ? "daily_cap" : "")) : "offline");

/** `/owner`: the requests waiting for a yes, and the call it starts. Linked from nowhere. */
export function OwnerView() {
  const [lang, setLang] = useLang();
  const t = useMemo(() => translator(lang), [lang]);
  const [key, setKey] = useState("");
  const [typed, setTyped] = useState("");
  const [list, setList] = useState<Waiting[] | null>(null);
  const [problem, setProblem] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [invites, setInvites] = useState(false);
  const [stopped, setStopped] = useState<string[]>([]);
  const [watching, setWatching] = useState<string | null>(null);

  const load = useCallback(async (with_: string) => {
    if (!with_) return;
    try {
      setList(await waitingList(with_));
      setProblem(null);
    } catch (error) {
      const why = refusal(error);
      setProblem(why);
      if (why === "unauthorized") {
        setInvites(false);
        keepKey(null);
        setKey("");
        setList(null);
      }
    }
  }, []);
  useEffect(() => {
    const kept = readKey();
    setKey(kept);
    void load(kept);
  }, [load]);

  const open = (e: FormEvent) => {
    e.preventDefault();
    const k = typed.trim();
    if (!k) return;
    keepKey(k);
    setKey(k);
    setTyped("");
    void load(k);
  };
  const forget = () => { setInvites(false); setStopped([]); keepKey(null); setKey(""); setList(null); setWatching(null); };
  const stop = async (r: Waiting) => {
    if (!confirm(t("inv.stopConfirm", { shop: r.shop.name }))) return;
    setBusy(r.id);
    setProblem(null);
    try {
      await stopShop(key, r.id);
      setStopped(ids => [...ids, r.id]);
      await load(key);
    } catch (error) {
      setProblem(refusal(error));
    } finally { setBusy(null); }
  };
  const act = async (r: Waiting, yes: boolean) => {
    setBusy(r.id);
    setProblem(null);
    try {
      if (yes) setWatching((await approve(key, r.id)).run_id);
      else await decline(key, r.id);
      await load(key);
    } catch (error) {
      setProblem(refusal(error));
      await load(key);
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className={css.page}>
      <header className={css.top}>
        <Logo name={t("brand")} />
        <LangSwitch setLang={setLang} t={t} />
      </header>
      <section className={css.sheet}>
        <h1 className={css.title}>{t(invites ? "inv.title" : "owner.title")}</h1>
        {!key ? (
          <form className={css.key} onSubmit={open}>
            <label htmlFor="owner-key">{t("owner.key")}</label>
            <input id="owner-key" type="password" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
            <p className={css.small}>{t("owner.key.kept")}</p>
            <Button type="submit" disabled={!typed.trim()}>{t("owner.open")}</Button>
          </form>
        ) : (
          <p className={css.bar}>
            {!watching && <button type="button" onClick={() => {
              if (invites) void load(key);
              setInvites(!invites);
            }}>{t(invites ? "owner.title" : "inv.title")}</button>}
            {!invites && <button type="button" onClick={() => void load(key)}>{t("owner.refresh")}</button>}
            <button type="button" onClick={forget}>{t("owner.forget")}</button>
          </p>
        )}
        {problem && <p role="alert" className={css.problem}>{t(`owner.err.${problem}`)}</p>}
        {watching && <OwnerRun runId={watching} ownerKey={key} onBack={() => { setWatching(null); void load(key); }} t={t} />}
        {key && invites && <OwnerInvites ownerKey={key} t={t} />}
        {key && !invites && list && !watching && <Requests stopped={stopped} onStop={stop} list={list} busy={busy} onAct={(r, yes) => void act(r, yes)} t={t} />}
      </section>
    </main>
  );
}

/** Newest first. Who asked is a name only: the owner decides by the shop. No email, no number. */
export function Requests({ list, busy, onAct, onStop, stopped, t }: { onStop?(r: Waiting): void; stopped?: string[]; list: Waiting[]; busy: string | null; onAct(r: Waiting, yes: boolean): void; t: Translate }) {
  if (list.length === 0) return <p className={css.small}>{t("owner.none")}</p>;
  const when = (iso: string) => new Date(iso).toLocaleString(t.lang === "en" ? "en-IN" : `${t.lang}-IN`, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", numberingSystem: "latn" });
  return (
    <ol className={css.list}>
      {list.map((r) => {
        const why = whyWaiting(r.message);
        return (
          <li key={r.id} data-status={r.status}>
            <p className={css.item}>{r.item}{r.budget_inr !== null && <span> · {t("brief.budget", { price: rupees(r.budget_inr) })}</span>}</p>
            <p className={css.shop}>{[r.shop.name, r.shop.address].filter(Boolean).join(", ")}</p>
            <p className={css.small}>{[r.place, when(r.created_at), r.name, r.source === "referral" && t("owner.referral")].filter(Boolean).join(" · ")}</p>
            {r.invite_label && <p className={css.small}>{t("inv.by", { label: r.invite_label })}</p>}
            <p className={css.state}>
              <b>{t(`rs.step.${r.status === "failed" ? "failed" : r.status}`)}</b>
              {r.status === "waiting" && !stopped?.includes(r.id) && <span>{why ? t(why) : r.message}</span>}
            </p>
            {onStop && r.canStop && (stopped?.includes(r.id) ? <p role="status">{t("inv.stopped")}</p> :
              <button className={css.stop} disabled={busy !== null} onClick={() => onStop(r)}>{t("inv.stop")}</button>)}
            {r.status === "waiting" && (
              <div className={css.act}>
                {r.callable && !stopped?.includes(r.id) &&
                  <Button disabled={busy !== null} onClick={() => onAct(r, true)}>{t("owner.approve")}</Button>}
                <Button look="plain" disabled={busy !== null} onClick={() => onAct(r, false)}>{t("owner.decline")}</Button>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** The call it started, as a search's page shows a call: the run's own events, read as they come. */
function OwnerRun({ runId, ownerKey, onBack, t }: { runId: string; ownerKey: string; onBack(): void; t: Translate }) {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [answering, setAnswering] = useState(false);
  const [problem, setProblem] = useState<Refusal | null>(null);
  const clock = useMemo(() => new LiveClock(), []);
  const shown = useShown("live");
  const state = useMemo(() => reduceAll(events), [events]);
  const ended = Boolean(state.ended) && !openProposal(state);

  useEffect(() => {
    let on = true;
    let timer: ReturnType<typeof setTimeout>;
    let after = 0;
    const look = async () => {
      try {
        const more = await runEvents(runId, after);
        if (!on) return;
        if (more.length) {
          after = more.at(-1)!.seq;
          for (const e of more) clock.heard(Date.parse(e.at));
          setEvents((all) => [...all, ...more.filter((e) => !all.some((a) => a.seq === e.seq))]);
          if (more.some((e) => e.type === "run.ended")) return;
        }
      } catch { /* the next look */ }
      if (on) timer = setTimeout(look, LOOK_MS);
    };
    void look();
    return () => { on = false; clearTimeout(timer); };
  }, [runId, clock]);

  const answer = async (accepted: boolean) => {
    const open = openProposal(state);
    if (!open) return;
    setAnswering(true);
    try {
      await answerReferral(ownerKey, runId, open.proposal_id, accepted);
      setEvents([...(await runEvents(runId, 0))]);
    } catch (error) {
      setProblem(refusal(error));
    } finally {
      setAnswering(false);
    }
  };
  const run: Run = { state, clock, playing: !ended, shown, begin() {}, begun: true, answer: (yes) => void answer(yes), answering, recorded: null };
  const honest = t("rs.honest");
  return (
    <div className={css.run}>
      <p className={css.bar}><button type="button" onClick={onBack}>{t("owner.back")}</button></p>
      <RunPage run={{ ...run, hitch: problem ? t(`owner.err.${problem}`) : null }} stage={stageOf(state)} honest={{ plan: honest, live: honest, result: honest }} onChange={onBack} onAgain={onBack} again={t("owner.list")} t={t} />
    </div>
  );
}
