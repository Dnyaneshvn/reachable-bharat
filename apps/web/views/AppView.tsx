"use client";

import { initialState, type RunEvent, type RunState } from "@reachable/run";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { Logo } from "@/components/Logo.tsx";
import { MapCredit, TownView } from "@/components/TownView.tsx";
import { NO_LIMITS } from "@/lib/app/limits.ts";
import { stageOf } from "@/lib/app/rows.ts";
import { keep, type Kept } from "@/lib/app/searches.ts";
import { shopName, translator } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { useSearch } from "@/lib/live/use-search.ts";
import { isSynthetic } from "@/lib/run/flags.ts";
import { phase } from "@/lib/run/phase.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import { useReplay } from "@/lib/run/use-replay.ts";
import { useSpeaking } from "@/lib/run/use-speaking.ts";
import { Ask, type Wanted } from "./app/Ask.tsx";
import { RunPage, type Run } from "./app/RunPage.tsx";
import { Searches } from "./app/Searches.tsx";
import css from "./AppView.module.css";
import { workShot } from "./shots.ts";

/** A search that has already happened: one of the site's recordings, or one kept in this browser. */
interface Tape {
  events: readonly RunEvent[];
  recording?: string | undefined;
  /** It was kept, so it is on the list already. */
  kept?: Kept | undefined;
  /** Open paused, right after this event. */
  at?: number | undefined;
}

// Demo searches run from here (prompts/backend-06.md).
const ORIGIN = { name: "Phaltan", lat: 17.9908, lng: 74.4299 };
const SPEEDS = [1, 2, 4];
const NONE: readonly RunEvent[] = [];
const EMPTY: RunState = initialState();

/** Where a buyer uses Reachable: the town at night, and beside it one page that changes as the search goes. */
export function AppView({ recordings }: { recordings: RecordingInfo[] }) {
  const [lang, setLang] = useLang();
  const t = useMemo(() => translator(lang), [lang]);
  const [chosen, setPage] = useState<"ask" | "run" | "searches">("ask");
  const [wanted, setWanted] = useState<Wanted>({ text: "", limits: NO_LIMITS, speaks: "mr" });
  const [tape, setTape] = useState<Tape | null>(null);
  const [speed, setSpeed] = useState(1);
  const [lost, setLost] = useState(false);
  const live = useSearch();
  // A search that was refused goes back to the question, where the recorded ones are offered.
  const page = chosen === "run" && !tape && live.status === "idle" && live.problem ? "ask" : chosen;

  const events = tape?.events ?? NONE;
  const moment = useMemo(() => {
    // It opens on the plan: everything that was known before the first shop was called.
    const from = Math.max(0, events.findIndex((e) => e.type === "call.started"));
    return { from, best: from };
  }, [events]);
  const replay = useReplay(events, { moment, speed, still: false, waits: !tape?.kept, each: true });

  const { setPlaying, seek } = replay;
  useEffect(() => {
    const event = tape?.at && tape.events.find((e) => e.seq === tape.at);
    if (!event) return;
    setPlaying(false);
    seek(Date.parse(event.at));
  }, [tape, setPlaying, seek]);

  const watch = useCallback(async (id: string, more: Omit<Tape, "events"> = {}) => {
    try {
      const response = await fetch(`/recordings/${encodeURIComponent(id)}`);
      if (!response.ok) throw new Error(`${response.status}`);
      setTape({ events: (await response.json()) as RunEvent[], recording: id, ...more });
      setLost(false);
      setPage("run");
    } catch (error) {
      console.error("The recording could not be read.", error);
      setLost(true);
      setPage("ask");
    }
  }, []);

  // `?item=` fills the question in. `?watch=<recording>` opens one, and `&at=<seq>` holds it there.
  useEffect(() => {
    const asked = new URLSearchParams(location.search);
    const item = asked.get("item");
    const id = asked.get("watch");
    if (item) setWanted((w) => ({ ...w, text: item }));
    if (id) void watch(id, { at: Number(asked.get("at")) || undefined });
  }, [watch]);

  const running = page === "run";
  const latest = useRef<Kept | null>(null);
  const state = !running ? EMPTY : tape ? replay.state : live.state;
  const clock = tape ? replay.clock : live.clock;
  const playing = tape ? replay.playing : live.status === "on";
  // A search that can't be followed any further ends where it was.
  const cut = !tape && live.status === "done" && !state.ended;
  const stage = cut ? "result" as const : stageOf(state);
  const speaking = useSpeaking(state, clock);

  const find = () => {
    setTape(null);
    setLost(false);
    const { text, limits, speaks } = wanted;
    setPage("run");
    void live.plan({
      text: text.trim(), buyer_lang: `${lang}-IN`, call_lang: `${speaks}-IN`, origin: ORIGIN, radius_km: limits.km,
      ...(limits.price !== null && { max_price_inr: limits.price }), ...(limits.by !== "any" && { needed_by: limits.by }),
    });
  };
  const leave = () => {
    if (latest.current) keep(latest.current);
    if (tape) replay.setPlaying(false);
    else live.leave();
  };
  /** Back to the question. What was typed is still there; a recording brings its own. */
  const back = () => {
    const { brief } = state;
    if (!wanted.text && brief) setWanted((w) => ({ ...w, text: (lang === "en" && brief.item_en) || brief.item, limits: { ...w.limits, price: brief.budget_inr ?? null } }));
    leave();
    setPage("ask");
  };

  // Written down when the first shop is called, at each turn the search takes, and when the page is left.
  const started = useRef({ run: "", at: 0 });
  useEffect(() => {
    const { started: first, brief } = state;
    if (!running) started.current = { run: "", at: 0 };
    latest.current = null;
    if (!running || !brief || state.calls.length === 0 || tape?.kept) return;
    const id = tape?.recording ?? first?.run ?? "";
    if (started.current.run !== id) started.current = { run: id, at: Date.now() };
    latest.current = {
      id, at: started.current.at, ...wanted, text: wanted.text || brief.item, item: brief.item, item_en: brief.item_en,
      outcome: state.ended?.reason ?? "open",
      ...(tape ? { recording: tape.recording } : { events: [...state.events], taken: live.taken }),
    };
  });
  const ended = state.ended?.reason;
  const calling = state.calls.length > 0;
  useEffect(() => {
    const write = () => { if (latest.current) keep(latest.current); };
    write();
    addEventListener("pagehide", write);
    return () => removeEventListener("pagehide", write);
  }, [stage, ended, calling, running]);

  const open = (one: Kept) => {
    setWanted({ text: one.text, limits: one.limits, speaks: one.speaks });
    if (one.recording) return void watch(one.recording, { kept: one });
    setTape({ events: one.events ?? NONE, kept: one });
    setPage("run");
  };

  // A new page starts at its top, with the focus on what it is about. The consent question sees to its own.
  const column = useRef<HTMLDivElement>(null);
  const showing = running ? stage : page;
  const first = useRef(true);
  // Before the page's own effects: the question form scrolls down to its trouble, and that has to stand.
  useLayoutEffect(() => {
    const el = column.current;
    if (!el) return;
    if (first.current) {
      first.current = false;
      return;
    }
    if (showing === "gate") return;
    if (showing !== "live") el.scrollTop = 0;
    (el.querySelector<HTMLElement>("[data-focus]") ?? el).focus({ preventScroll: true });
  }, [showing]);

  const taken = tape ? tape.kept?.taken ?? [] : live.taken;
  const you = state.leads.find((l) => taken.includes(l.lead_id) && state.calls.some((c) => c.lead_id === l.lead_id));
  // Every live search is in the demo town. The older recordings are invented from end to end, and say so.
  const demo = !tape?.recording || isSynthetic(state.started);
  const run: Run = {
    state, clock, playing, recorded: tape ? replay.recorded : null,
    levels: tape ? undefined : live.levels ?? undefined,
    begin: tape ? () => replay.setPlaying(true) : live.begin,
    begun: !tape && live.begun,
    answer: tape ? replay.answer : live.answer,
    answering: !tape && live.answering,
    live: tape ? undefined : { taken: live.taken, take: (id) => void live.take(id), pickUp: live.pickUp, hangUp: live.hangUp, speaking: live.speaking },
    hitch: tape ? null : live.hitch === "mic" ? t("app.hitch.mic") : live.hitch === "nomic" ? t("try.error.nomic") : live.hitch === "answer" ? t("app.hitch.answer") : live.hitch ? t("app.hitch.take") : live.problem?.kind ? t(live.problem.kind === "lost" ? "app.trouble.lost" : "app.trouble.offline") : null,
  };
  const now = phase(state);
  const frame = useMemo(() => workShot(now, !running || state.leads.length === 0), [now, running, state.leads.length]);
  const going = running && (stage === "live" || stage === "gate");

  return (
    <main className={css.app} data-stage={showing} data-paused={tape && running && !playing && going && stage !== "gate" ? "" : undefined}>
      <section className={css.map}>
        <TownView
          state={state} speaking={speaking} frame={frame} held={running && stage === "gate"} still={false} hero picture="work"
          wide={running && (tape ? tape.events.some((e) => e.type === "proposal.raised") : calling)} t={t}
        />
        <header data-over-map className={css.top}>
          <Link href="/" className={css.brand} aria-label={t("nav.home")}><Logo name={t("brand")} /></Link>
          <LangSwitch setLang={setLang} t={t} />
        </header>
        <MapCredit className={css.credit} />
      </section>
      <div ref={column} className={css.column} tabIndex={-1}>
        <nav className={css.bar}>
          {going ? <button type="button" onClick={() => { leave(); setPage("ask"); }}>{t("app.stop")}</button>
            : page !== "ask" ? <button type="button" onClick={back}>{t("app.new")}</button> : <span />}
          {!tape && going && live.levels && (
            <button type="button" onClick={() => (live.muffled ? live.unmuffle() : live.mute(!live.muted))}>{t(live.muffled || live.muted ? "try.sound" : "app.mute")}</button>
          )}
          {!going && page !== "searches" && <button type="button" onClick={() => { if (running) leave(); setPage("searches"); }}>{t("app.searches")}</button>}
        </nav>
        {page === "searches" ? <Searches onOpen={open} t={t} />
          : page === "ask" ? <Ask wanted={wanted} onChange={setWanted} onFind={find} problem={lost ? { kind: "recording" } : live.problem} recordings={recordings} onWatch={(id) => void watch(id)} t={t} />
          : <RunPage
              run={run} stage={stage} onChange={back} onAgain={back} t={t}
              honest={{ plan: t(demo ? "app.demo.plan" : "recorded"), result: you ? t("app.demo.you", { shop: shopName(you.shop, lang) }) : t(demo ? "app.demo" : "recorded") }}
            />}
        {tape && stage === "live" && running && (
          <div className={css.player}>
            <p>{t("app.recorded")}</p>
            <button type="button" aria-label={t(playing ? "lab.pause" : "lab.play")} className={css.play} onClick={() => setPlaying(!playing)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">{playing ? <path d="M7 5h3v14H7zM14 5h3v14h-3z" /> : <path d="M7 4l13 8-13 8z" />}</svg>
            </button>
            <div role="group" aria-label={t("lab.speed")}>
              {SPEEDS.map((s) => <button key={s} type="button" aria-pressed={s === speed} onClick={() => setSpeed(s)}>{s}×</button>)}
            </div>
          </div>
        )}
        <p role="status" className="sr-only">{running && !cut ? news(state, t) : ""}</p>
      </div>
    </main>
  );
}

/** What just happened, for whoever can't see the map: the call and its status, then its answer. */
function news(state: RunState, t: ReturnType<typeof translator>): string {
  const call = state.calls.at(-1);
  const lead = state.leads.find((l) => l.lead_id === call?.lead_id);
  if (!call || !lead || state.summary) return state.summary ? (t.lang === "en" ? state.summary.text_en : state.summary.text) : "";
  const verdict = state.verdicts[lead.lead_id];
  const said = verdict?.call_id === call.call_id ? t(`verdict.${verdict.has_item}`) : t(`status.${call.status ?? "dialing"}`);
  return `${shopName(lead.shop, t.lang)}: ${said}`;
}
