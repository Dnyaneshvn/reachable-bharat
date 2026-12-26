"use client";

import { initialState, type RunEvent, type RunState } from "@reachable/run";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { Logo } from "@/components/Logo.tsx";
import { SoundSwitch } from "@/components/SoundSwitch.tsx";
import { MapCredit, TownView, type Sky } from "@/components/TownView.tsx";
import { NO_LIMITS } from "@/lib/app/limits.ts";
import { settle } from "@/lib/app/questions.ts";
import { useShown } from "@/lib/app/shown.ts";
import { stageOf } from "@/lib/app/rows.ts";
import { keep, type Kept } from "@/lib/app/searches.ts";
import { KNOWN, useTowns, type Town } from "@/lib/app/towns.ts";
import { isUiLang, shopName, translator } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { townAt } from "@/lib/map/towns.ts";
import { useSearch } from "@/lib/live/use-search.ts";
import { isSynthetic } from "@/lib/run/flags.ts";
import { answerOf } from "@/lib/run/outcome.ts";
import { phase } from "@/lib/run/phase.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import { openSound, useSound } from "@/lib/run/sound.ts";
import { useReplay } from "@/lib/run/use-replay.ts";
import { useLoud, useSpeaking } from "@/lib/run/use-speaking.ts";
import { fetchRecording, type Voices } from "@/lib/run/voices.ts";
import { Ask, type Wanted } from "./app/Ask.tsx";
import { Place } from "./app/Place.tsx";
import { RunPage, type Run } from "./app/RunPage.tsx";
import { Searches } from "./app/Searches.tsx";
import css from "./AppView.module.css";
import { workShot } from "./shots.ts";

/** A search that has already happened: one of the site's recordings, or one kept in this browser. */
interface Tape {
  events: readonly RunEvent[];
  recording?: string | undefined;
  voices?: Voices | null;
  /** It was kept, so it is on the list already. */
  kept?: Kept | undefined;
  /** Open paused, right after this event. */
  at?: number | undefined;
}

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
  const { towns, town, choose } = useTowns();
  const sound = useSound(Boolean(tape?.voices));
  const shown = useShown(tape?.recording ? "recorded" : "live");
  // A search that was refused goes back to the question, where the recorded ones are offered.
  const page = chosen === "run" && !tape && live.status === "idle" && live.problem ? "ask" : chosen;

  const events = tape?.events ?? NONE;
  const moment = useMemo(() => {
    // It opens on the plan: everything that was known before the first shop was called.
    const from = Math.max(0, events.findIndex((e) => e.type === "call.started"));
    return { from, best: from };
  }, [events]);
  const replay = useReplay(events, { moment, speed, still: false, waits: !tape?.kept, each: true, voices: tape?.voices ?? null, sound: sound.on, soon: sound.wanted });

  const { setPlaying, seek } = replay;
  useEffect(() => {
    const event = tape?.at && tape.events.find((e) => e.seq === tape.at);
    if (!event) return;
    setPlaying(false);
    seek(Date.parse(event.at));
  }, [tape, setPlaying, seek]);

  const { can, wanted: aloud } = sound;
  const watch = useCallback(async (id: string, more: Omit<Tape, "events"> = {}) => {
    // Now, while this is still the press that asked for it.
    if (can && aloud) openSound();
    try {
      const voiced = recordings.some((r) => r.id === id && r.voiced);
      setTape({ ...(await fetchRecording(id, voiced)), recording: id, ...more });
      setLost(false);
      setPage("run");
    } catch (error) {
      console.error("The recording could not be read.", error);
      setLost(true);
      setPage("ask");
    }
  }, [recordings, can, aloud]);

  // `?item=` fills the question in. `?watch=<recording>` opens one, and `&at=<seq>` holds it there.
  useEffect(() => {
    const asked = new URLSearchParams(location.search);
    const item = asked.get("item");
    const source = asked.get("source") === "voice" ? "voice" as const : undefined;
    const id = asked.get("watch");
    if (item) setWanted((w) => ({ ...w, text: item, source }));
    if (id) void watch(id, { at: Number(asked.get("at")) || undefined });
  }, [watch]);

  const running = page === "run";
  const latest = useRef<Kept | null>(null);
  const state = !running ? EMPTY : tape ? replay.state : live.state;
  const clock = tape ? replay.clock : live.clock;
  const playing = tape ? replay.playing : live.status === "on";
  // A search that can't be followed any further ends where it was.
  const limits = useMemo(() => settle(wanted.limits, state.questions), [wanted.limits, state.questions]);
  const cut = !tape && live.status === "done" && !state.ended;
  const stage = cut ? "result" as const : stageOf(state);
  const voices = tape?.voices ?? null;
  const levels = tape ? replay.levels : live.levels ?? undefined;
  const speaking = useSpeaking(state, clock, voices);
  const loud = useLoud(levels, clock, speaking);

  const find = () => {
    setTape(null);
    setLost(false);
    const { text, limits, speaks, source = "text" } = wanted;
    setPage("run");
    void live.plan({
      text: text.trim(), buyer_lang: `${lang}-IN`, call_lang: `${speaks}-IN`, town: town.id, radius_km: limits.km, source,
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
    // What was answered on the way is part of the question now.
    setWanted((w) => ({ ...w, limits }));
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
      id, at: started.current.at, ...wanted, limits, text: wanted.text || brief.item, item: brief.item, item_en: brief.item_en,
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
    levels, voices, shown, sound: sound.on, soundless: replay.soundless,
    asking: tape ? undefined : { all: state.questions, text: wanted.text.trim(), limits: wanted.limits, lang: state.started?.buyer_lang, reply: live.reply, say: live.say },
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

  // A recording, or a search kept earlier, can start from another town than the one chosen now.
  const origin = state.started?.origin;
  const elsewhere = origin && townAt(origin);
  const home = useMemo((): Town => (elsewhere && elsewhere !== town.id ? KNOWN[elsewhere] : town), [elsewhere, town]);

  // Above India until the first shop is about to be called, then down to the town.
  const up = !running || stage === "reading" || stage === "asking" || (stage === "plan" && !(tape ? playing : live.begun));
  const [landed, setLanded] = useState(false);
  if (up && landed) setLanded(false);
  const whole = up || !landed;
  const land = useCallback(() => setLanded(true), []);
  const app = useRef<HTMLElement>(null);
  // Only the first call is come down to. Opened anywhere later, the picture changes.
  const fly = running && !tape?.at && !tape?.kept && stage !== "result" && state.calls.length < 2;
  const sky = useMemo((): Sky => ({
    up, home, fly,
    covered: !whole ? null : () => {
      const [page, side] = [app.current, column.current];
      if (!page || !side) return { right: 0, bottom: 0 };
      return innerWidth < 760 ? { right: 0, bottom: Math.round(page.clientHeight * 0.6) } : { right: side.offsetWidth, bottom: 0 };
    },
  }), [up, home, fly, whole]);
  const move = (next: Town) => {
    choose(next);
    const speaks = next.lang.slice(0, 2);
    if (isUiLang(speaks)) setWanted((w) => ({ ...w, speaks }));
  };

  return (
    <main ref={app} className={css.app} data-stage={showing} data-sky={up || undefined} data-whole={whole || undefined} data-paused={tape && running && !playing && going && stage !== "gate" ? "" : undefined}>
      <section className={css.map}>
        <TownView
          state={state} speaking={speaking} loud={loud} frame={frame} held={running && stage === "gate"} still={false} hero picture="work" sky={sky} onArrive={land}
          wide={running && (tape ? tape.events.some((e) => e.type === "proposal.raised") : calling)} t={t}
        />
        <div className={css.shade} aria-hidden="true" />
        <header data-over-map className={css.top}>
          <Link href="/" className={css.brand} aria-label={t("nav.home")}><Logo name={t("brand")} /></Link>
          <LangSwitch setLang={setLang} t={t} />
        </header>
        <MapCredit className={css.credit} night={whole} />
      </section>
      <div ref={column} className={css.column} tabIndex={-1}>
        <nav className={css.bar}>
          {going ? <button type="button" onClick={() => { leave(); setPage("ask"); }}>{t("app.stop")}</button>
            : page !== "ask" ? <button type="button" onClick={back}>{t("app.new")}</button>
            : <Place towns={towns} town={town} onChoose={move} t={t} />}
          {!tape && going && live.levels && (
            <button type="button" onClick={() => (live.muffled ? live.unmuffle() : live.mute(!live.muted))}>{t(live.muffled || live.muted ? "try.sound" : "app.mute")}</button>
          )}
          {going && voices && <SoundSwitch {...{ sound, clock, levels, t }} failed={replay.soundless} onRetry={replay.retry} onListen={() => { if (!playing && stage === "live") setPlaying(true); }} />}
          {!going && page !== "searches" && <button type="button" onClick={() => { if (running) leave(); setPage("searches"); }}>{t("app.searches")}</button>}
        </nav>
        {page === "searches" ? <Searches onOpen={open} t={t} />
          : page === "ask" ? <Ask wanted={wanted} onChange={setWanted} onFind={find} town={town} choice={towns.length > 1} problem={lost ? { kind: "recording" } : live.problem} recordings={recordings} onWatch={(id) => void watch(id)} t={t} />
          : <RunPage
              run={run} stage={stage} onChange={back} onAgain={back} t={t}
              honest={{ plan: t(demo ? "app.demo.plan" : "recorded"), live: t(demo ? "app.demo.live" : "recorded"), result: you ? t("app.demo.you", { shop: shopName(you.shop, lang) }) : t(demo ? "app.demo" : "recorded") }}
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
  const said = verdict?.call_id === call.call_id ? t(`verdict.${answerOf(state, lead)}`) : t(`status.${call.status ?? "dialing"}`);
  return `${shopName(lead.shop, t.lang)}: ${said}`;
}
