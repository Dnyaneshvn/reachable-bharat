"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/Button.tsx";
import { initialState } from "@reachable/run";
import { MapCredit, TownView } from "@/components/TownView.tsx";
import { OnlineShops } from "@/components/OnlineShops.tsx";
import { useArea } from "@/lib/app/use-place.ts";
import { townAt } from "@/lib/map/towns.ts";
import { previewModel, realModel, verdict } from "@/scene/real.ts";
import { browseShot } from "./shots.ts";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { Logo } from "@/components/Logo.tsx";
import { rupees, translator, type Translate } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import { answerRealSearch, hasShopPosition, readRealSearch, readTestRecording, publicText, repeatSearch, resultDraft, type RealSearch, type SearchCall, type SearchQuestion, type SearchAnswer } from "@/lib/live/real-search.ts";
import { tokenOf } from "@/lib/live/requests.ts";
import { checkInvite, keptInvite, INVITE_KEY, type Invite } from "@/lib/live/invites.ts";
import { ShopChoices, Shopkeeper, selectedIds } from "./app/SearchForm.tsx";
import { TestPhone } from "./app/TestPhone.tsx";
import form from "./app/ShopRequest.module.css";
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
const whole = browseShot(Infinity);
const frame: typeof whole = (model, phone) => {
  const shot = whole(model, phone);
  if (!model.active || matchMedia("(prefers-reduced-motion: reduce)").matches) return shot;
  return { ...shot, lean: model.shops.find(shop => shop.id === model.active) };
};

function SearchMap({ search, origin, question, looking, t }: {
  search: RealSearch; origin: { lat: number; lng: number }; question: SearchQuestion | undefined; looking: boolean; t: Translate;
}) {
  const model = useMemo(() => {
    if (question) return previewModel(origin, question.shops ?? []);
    if (search.own_phone) return realModel({ ...search, calls: search.calls.map(row => ({
      ...row, ...origin, unlocated: false, shop: t("self.name"),
    })) }) ?? undefined;
    return realModel(search) ?? undefined;
  }, [search, question, origin, t]);
  const mapped = townAt(origin);
  const around = useArea(mapped ? undefined : origin);
  const map = around.status === "ready" ? around.area.map : null;
  return <section className={css.map}>
    <TownView looking={looking} state={empty} real={model} speaking={null} frame={frame} still={false} hero picture="work"
      sky={{ home: { ...origin, name: question?.place?.name ?? search.place }, up: false, fly: false, covered: null }}
      area={{ id: map ? `${origin.lat},${origin.lng}` : "loading", map }} t={t} />
    {model && <OnlineShops shops={model.online} t={t} />}
    <MapCredit className={css.credit} night={false} buildings={!!mapped} />
  </section>;
}

function Live({ id, token, t }: { id: string; token: string; t: Translate }) {
  const [search, setSearch] = useState<RealSearch | null>(null);
  const [error, setError] = useState<"rs.offline" | "rs.gone" | null>(null);
  const [pending, setPending] = useState<SearchAnswer | null>(null);
  const [problem, setProblem] = useState("");
  const busy = !!pending;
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

  const answer = async (_id: string, _token: string, said: SearchAnswer) => {
    setPending(said);
    setProblem("");
    try {
      setSearch(await answerRealSearch(id, token, said));
      setError(null);
      return { accepted: said.accepted };
    } catch (e) {
      if (search?.questions.some(q => q.proposal_id === said.proposal_id && (q.kind === "choose" || (q.kind === "farther" && said.accepted)))) {
        setProblem(e instanceof ApiProblem && publicText(e.said) || t("ref.trouble"));
      }
      throw e;
    } finally { setPending(null); }
  };

  if (!search || error === "rs.gone") return <p role="status" className={css.sheet}>{t(error ?? "rs.loading")}</p>;
  const questions = search.status === "asking" && !search.own_phone ? search.questions : [];
  const looking = questions.find(q => q.kind === "farther" && pending?.accepted && q.proposal_id === pending.proposal_id);
  const question = looking ?? questions.find(q => q.kind === "choose");
  const area = question?.place;
  const origin = area && hasShopPosition(area) ? area : search.origin;
  return <div className={css.workspace}>
    {origin && hasShopPosition(origin) && <SearchMap search={search} origin={origin} question={question} looking={!!looking} t={t} />}
    <section className={css.record}>
      {error && <p role="status">{t(error)}</p>}
      <SearchRecord search={search} token={token} t={t}>
        {problem && <p role="alert" className={form.problem}>{problem}</p>}
        {questions.map(q =>
          <fieldset key={q.proposal_id} disabled={busy} className={css.question}>
            {looking === q ? <FartherLoader place={q.place?.name ?? search.place} t={t} /> :
              q.kind === "choose" ? <ChooseShops question={q} t={t} send={said => void answer(id, token, said).catch(() => {})} /> :
              <ReferralCard asked={q} farther={q.kind === "farther"} id={id} token={token}
                lang={search.language} send={answer} onDone={() => {}} t={t} />}
          </fieldset>)}
      </SearchRecord>
    </section>
  </div>;
}

export function FartherLoader({ place, t }: { place: string; t: Translate }) {
  return <p role="status" className={css.say}>{t("search.around", { place })}</p>;
}

export function choices({ proposal_id, shops = [] }: SearchQuestion, off: Set<string>) {
  const shop_ids = selectedIds(shops, off);
  return {
    call: shop_ids.length ? { proposal_id, accepted: true as const, shop_ids } : null,
    stop: { proposal_id, accepted: false as const },
  };
}

export function ChooseShops({ question, send, t }: { question: SearchQuestion; send(value: SearchAnswer): void; t: Translate }) {
  const [off, setOff] = useState(new Set<string>());
  const shops = question.shops ?? [];
  const { call, stop } = choices(question, off);
  return <div className={form.form}>
    <h2 className={form.title}>{t("search.near", { place: question.place?.name ?? "" })}</h2>
    <p>{t("search.choose")}</p>
    <ShopChoices shops={shops} off={off} setOff={setOff} busy={false} t={t} />
    <div className={form.act}>
      <Button disabled={!call} onClick={() => call && send(call)}>{t("search.callThese")}</Button>
      <Button look="plain" onClick={() => send(stop)}>{t("search.stop")}</Button>
    </div>
  </div>;
}

function PhoneOffer({ search, t }: { search: RealSearch; t: Translate }) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let current = true;
    const token = keptInvite();
    if (token) void checkInvite(token).then(info => {
      if (current && keptInvite() === token) setInvite(info);
    }).catch(() => {});
    const changed = (e: StorageEvent) => {
      if (!e.key || e.key === INVITE_KEY) { current = false; setInvite(null); }
    };
    window.addEventListener("storage", changed);
    return () => { current = false; window.removeEventListener("storage", changed); };
  }, []);
  if (!invite) return null;
  const draft = resultDraft(search);
  if (!draft) return null;
  return open ? <TestPhone draft={draft} left={invite.left_today} close={() => setOpen(false)} t={t} /> :
    <button type="button" className={form.alternative} onClick={() => setOpen(true)}>{t("self.offer")}</button>;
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

function TestRecording({ id, token, t }: { id: string; token: string; t: Translate }) {
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const objectUrl = useRef<string | null>(null);
  useEffect(() => () => {
    request.current?.abort();
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
  }, []);

  const load = async () => {
    if (request.current) return;
    const controller = request.current = new AbortController();
    setLoading(true);
    setFailed(false);
    try {
      const wav = await readTestRecording(id, token, controller.signal);
      if (controller.signal.aborted) return;
      objectUrl.current = URL.createObjectURL(wav);
      setSource(objectUrl.current);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  return <div className={css.recording}>
    {source ? <audio controls controlsList="nodownload" autoPlay src={source} aria-label={t("self.play")} onError={() => {
      URL.revokeObjectURL(source);
      objectUrl.current = null;
      setSource(null);
      setFailed(true);
    }} /> :
      <Button look="plain" type="button" onClick={() => void load()} disabled={loading} aria-busy={loading}>
        {t(loading ? "self.audioLoading" : "self.play")}
      </Button>}
    {failed && <p role="status" className={css.detail}>{t("self.audioUnavailable")}</p>}
  </div>;
}

function distance(row: RealSearch["skipped"][number] | SearchCall, t: Translate) {
  const km = row.road_km;
  return !hasShopPosition(row) || km == null ? "" : " · " + t("km.about", { km: Number(km.toFixed(1)) });
}

function outcome(row: SearchCall, t: Translate) {
  if (row.status === "connected" || (row.status === "calling" && row.reached)) return t("status.connected");
  if (row.status === "calling") return t("rs.step.calling");
  if (!row.reached || row.status === "failed") return t("rs.noanswer");
  if (row.has_item === "yes" && row.price_inr != null) return t("outcome.price", { price: rupees(row.price_inr) });
  return t(`outcome.${row.has_item}`);
}

const stops: Partial<Record<string, Parameters<Translate>[0]>> = {
  shops_closed: "search.closed", no_numbers: "search.empty", search_cap: "search.cap", invite_cap: "search.day", daily_cap: "unified.shared",
  invite_off: "join.invalid", real_calls_off: "search.off", not_configured: "search.off",
  none_farther: "search.farther_none",
};

export function SearchRecord({ search: s, token, t, children }: {
  search: RealSearch; token?: string; t: Translate; children?: React.ReactNode;
}) {
  const deal = s.deal && verdict(s.deal, s.budget_inr).state === "yes" ? s.deal : null;
  const best = deal ?? s.best_over;
  const capped = s.reason === "invite_cap" || s.reason === "daily_cap";
  const reason = stops[s.reason ?? ""] ?? "search.stopped";
  return <>
    <div aria-live="polite">
      {s.own_phone && <p className={css.progress}>{t("self.result")}</p>}
      <p className={css.progress}>{t("search.count", { count: s.calls.length, limit: s.limit })}</p>
      <h1 className={css.item}>{s.item}{s.budget_inr != null && <span> · {t("brief.budget", { price: rupees(s.budget_inr) })}</span>}</h1>
      <p className={css.from}>{s.place}</p>
      {(s.status === "stopped" || capped) && <p className={css.say}>{t(reason)}</p>}
      {best ? <div className={css.best}>
        <p className={css.kicker}>{t(deal ? "search.deal" : "search.over")}</p>
        <h2 className={css.line} data-end={deal ? "found" : "over"}>{s.own_phone ? t("self.name") : best.shop}{best.price_inr != null && " · " + rupees(best.price_inr)}</h2>
        <p className={css.from}>{s.place}{!s.own_phone && distance(best, t)}</p>
      </div> : !capped && s.status === "done" && <p className={css.say}>{t("search.none")}</p>}
    </div>
    {children}
    <ol className={css.calls} aria-label={t("rs.call")} aria-live="polite">
      {s.calls.map((row, i) => <li key={row.request_id} data-live={row.status === "calling" || row.status === "connected"}>
        <span className={css.number}>{i + 1}</span>
        <div>
          <h2>{s.own_phone ? t("self.name") : row.shop}<span className={css.from}>{s.own_phone ? " · " + s.place : distance(row, t)}</span></h2>
          <CallSummary row={row} language={s.language} t={t} />
          {s.own_phone && token && row.status === "done" && row.reached && <TestRecording id={s.id} token={token} t={t} />}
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
      {s.skipped.map((row, i) => <p key={i}>{row.shop}{distance(row, t)}<br /><span lang="en">{row.reason}</span></p>)}
    </section>}
    {!capped && !s.own_phone && !deal && (s.status === "done" || s.status === "stopped") && <>
      <Shopkeeper item={s.item} t={t} />
      <PhoneOffer search={s} t={t} />
    </>}
    <p className={css.keep}>{t("search.keep")}</p>
    <a className={css.again} href={capped ? `/app?again=1&fallback=${s.reason}` : "/app?again=1"} onClick={() => repeatSearch(s)}>{t(capped ? "unified.same" : s.own_phone ? "self.real" : "app.again")}</a>
  </>;
}
