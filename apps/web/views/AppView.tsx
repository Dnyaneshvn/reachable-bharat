"use client";

import { initialState, type Lang, type RunEvent, type RunState } from "@reachable/run";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Logo } from "@/components/Logo.tsx";
import { SoundSwitch } from "@/components/SoundSwitch.tsx";
import { MapCredit, TownView, type Pin, type Sky } from "@/components/TownView.tsx";
import { NO_LIMITS } from "@/lib/app/limits.ts";
import { settle } from "@/lib/app/questions.ts";
import { useShown } from "@/lib/app/shown.ts";
import { stageOf } from "@/lib/app/rows.ts";
import { setFolded, useFolded } from "@/lib/app/fold.ts";
import { useNotice } from "@/lib/app/notify.ts";
import { keep, type Kept } from "@/lib/app/searches.ts";
import { usePhone } from "@/lib/app/use-phone.ts";
import { readPlace, round } from "@/lib/app/places.ts";
import { fromPlace, KNOWN, useTowns, type Town } from "@/lib/app/towns.ts";
import { previewModel } from "@/scene/real.ts";
import { OnlineShops } from "@/components/OnlineShops.tsx";
import type { SceneModel } from "@/scene/model.ts";
import { readDraft, type Preview } from "@/lib/live/real-search.ts";
import { useArea } from "@/lib/app/use-place.ts";
import { shopName, translator } from "@/lib/i18n/index.ts";
import { townAt } from "@/lib/map/towns.ts";
import { useSearch } from "@/lib/live/use-search.ts";
import { isSynthetic } from "@/lib/run/flags.ts";
import { answerOf, endOf } from "@/lib/run/outcome.ts";
import { phase } from "@/lib/run/phase.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import { openSound, useSound } from "@/lib/run/sound.ts";
import { useReplay } from "@/lib/run/use-replay.ts";
import { useLoud, useSpeaking } from "@/lib/run/use-speaking.ts";
import { fetchRecording, type Voices } from "@/lib/run/voices.ts";
import { Ask, kindName, spokenAt, type Wanted } from "./app/Ask.tsx";
import { AREA_NOTE, AreaNote } from "./app/AreaNote.tsx";
import { useAccess } from "@/lib/app/use-access.ts";
import { Place } from "./app/Place.tsx";
import { Panel } from "./app/Panel.tsx";
import { Record } from "./app/Record.tsx";
import { RunPage, type Run } from "./app/RunPage.tsx";
import { Tell } from "./app/Tell.tsx";
import css from "./AppView.module.css";
import { browseShot, workShot } from "./shots.ts";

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
const t = translator("en");

/** Where a buyer uses Reachable: the town at night, and beside it one page that changes as the search goes. */
export function AppView({ recordings }: { recordings: RecordingInfo[] }) {
  const { lang } = t;
  const [chosen, setPage] = useState<"ask" | "run">("ask");
  const [wanted, setWanted] = useState<Wanted>({ text: "", limits: NO_LIMITS, speaks: "mr" });
  const [tape, setTape] = useState<Tape | null>(null);
  const [speed, setSpeed] = useState(1);
  const [lost, setLost] = useState(false);
  const live = useSearch();
  const { towns, town, choose, mine } = useTowns();
  const access = useAccess();
  const [fallback, setFallback] = useState<"invite_cap" | "daily_cap" | null>(null);
  const mode = access.status === "active" && !fallback ? "real" : "demo";
  const preference = useRef<string | null>(null);
  const setLanguage = (speaks: string, at = town) => {
    preference.current = JSON.stringify([round(at.lat), round(at.lng), speaks]);
    try { localStorage.setItem("reachable.callLanguage", preference.current); } catch { /* Tab only. */ }
    setWanted(w => ({ ...w, speaks }));
  };
  // A restored town can arrive after hydration. Its saved call language takes priority.
  useEffect(() => {
    let speaks = town.lang.slice(0, 2);
    try {
      const [lat, lng, language] = JSON.parse(preference.current ?? localStorage.getItem("reachable.callLanguage") ?? "[]");
      if (lat === round(town.lat) && lng === round(town.lng) && spokenAt(town).includes(language)) speaks = language;
    } catch { /* Use the place language. */ }
    setWanted(w => w.speaks === speaks ? w : { ...w, speaks });
  }, [town]);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const draft = params.has("again") && readDraft();
    if (!draft) return;
    const cap = params.get("fallback");
    if (cap === "daily_cap" || cap === "invite_cap") setFallback(cap);
    const { place, lang } = draft;
    const restored = readPlace({
      ...place, id: `draft-${place.lat}-${place.lng}`, name: place.label, state: place.state || "India", language: { lang },
    });
    if (!restored) return;
    const matches = (candidate: Town) => round(candidate.lat) === place.lat && round(candidate.lng) === place.lng &&
      [...new Set([candidate.from, candidate.name])].join(", ") === place.label;
    if (!mine || !matches(town)) choose(Object.values(KNOWN).find(matches) ?? fromPlace(restored));
    setWanted(w => ({ ...w, text: draft.item, limits: { ...w.limits, ...draft.demo, price: draft.budget_inr ?? null } }));
    setLanguage(restored.language.lang.slice(0, 2), fromPlace(restored));
    // Only opening the page restores the draft. The buyer can then pick another town.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A place chosen anywhere always has its area. A demo town has its own map and shops, and asks for the area round its
  // centre only for the real shops there.
  const around = useArea(town.place ?? (mode === "real" ? town : undefined));
  const area = around.status === "ready" ? around.area : null;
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
      text: text.trim(), buyer_lang: `${lang}-IN`, call_lang: `${speaks}-IN` as Lang, radius_km: limits.km, source,
      ...(town.place ? { place: { lat: round(town.lat), lng: round(town.lng) } } : { town: town.id }),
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
      place: [...new Set([home.from, home.name])].join(", "),
      shops: state.leads.filter((l) => state.calls.some((c) => c.lead_id === l.lead_id)).flatMap((l) => [l.shop.name, l.shop.name_local ?? ""]).filter(Boolean),
      // Ended "found" with only shops over the limit: the list says Not found, as the page does.
      outcome: state.ended?.reason === "found" && endOf(state) === "none" ? "exhausted" : state.ended?.reason ?? "open",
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

  // Away from the tab, the buyer is told when the search waits for them and when it ends. Never for a replay.
  useNotice(state, running && !tape && !cut, t, () => {
    const el = column.current;
    const at = el?.querySelector<HTMLElement>("[role=alertdialog], [data-focus]") ?? el;
    at?.scrollIntoView({ block: "nearest" });
    at?.focus({ preventScroll: true });
  });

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
  const going = running && (stage === "live" || stage === "gate");

  // A recording, or a search kept earlier, can start from another town than the one chosen now.
  const origin = state.started?.origin;
  const elsewhere = origin && townAt(origin);
  const home = useMemo((): Town => (elsewhere && elsewhere !== town.id ? KNOWN[elsewhere] : town), [elsewhere, town]);
  // Before a search, round a place chosen anywhere: what the mode shows. Nearest first; the far ones are only on the map.
  const [preview, setPreview] = useState<Preview | null>(null);
  const real = page === "ask" && mode === "real";
  const choosing = real && preview;
  const all = useMemo(() => choosing ? previewModel({ lat: round(town.lat), lng: round(town.lng) }, choosing.shops) : undefined, [choosing, town]);
  // While the shops are looked for, a pass of light goes out from the place; when they come, they light one by one.
  const [looking, setLooking] = useState(false);
  const lit = useReveal(all?.shops.length ?? 0);
  const selection = useMemo(() => all && { ...all, shops: all.shops.slice(0, lit) }, [all, lit]);
  const browsing = !running && area && town.place && home === town;
  const pins = useMemo((): Pin[] | undefined => {
    if (!browsing) return undefined;
    if (mode === "real") return (area.real ?? []).map((s) => ({ id: s.id, name: s.name, name_local: s.name_local, lat: s.lat, lng: s.lng, tag: kindName(s.kind, t) }));
    return area.demo.map((s) => ({ id: s.id, name: s.name, name_local: s.name_local, lat: s.place.lat, lng: s.place.lng, tag: t("shop.simulated") }));
  }, [browsing, mode, area, t]);
  const fits = useMemo(() => (!browsing ? 0 : mode === "real" ? Math.min(12, area.real?.length ?? 0) : area.demo.filter((s) => s.road_km <= area.radius_km).length), [browsing, mode, area]);
  // At the start the question is in the middle of the screen: the shops are shown above it.
  const frame = useMemo(() => {
    // Framed on every shop from the start, so the picture holds still while they light.
    if (all) return (m: SceneModel, phone: boolean) => browseShot(all.shops.length)({ ...m, shops: all.shops }, phone);
    return pins ? browseShot(fits, !running) : workShot(now, !running || state.leads.length === 0);
  }, [all, pins, fits, now, running, state.leads.length]);
  /** A place chosen anywhere is shown as soon as its map is here, and stays down for its search. */
  const placed = Boolean(area) && home === town && (!running || !tape);

  // Above India until the first shop is about to be called, then down to the town.
  const up = !selection && !placed && (!running || stage === "reading" || stage === "asking" || (stage === "plan" && !(tape ? playing : live.begun)));
  const [landed, setLanded] = useState(false);
  if (up && landed) setLanded(false);
  const whole = !selection && (up || !landed);
  const land = useCallback(() => setLanded(true), []);
  const app = useRef<HTMLElement>(null);
  // Only the first call is come down to. Opened anywhere later, the picture changes.
  const fly = (running && !tape?.at && !tape?.kept && stage !== "result" && state.calls.length < 2) || (placed && !running);
  const start = page === "ask";
  const notice = start && (access.status === "guest" || access.status === "waiting");
  const sky = useMemo((): Sky => ({
    up, home, fly, cover: start ? "start" : "column",
    covered: !whole ? null : () => {
      const [page, side] = [app.current, column.current];
      if (!page) return { right: 0, bottom: 0 };
      // The question stands in the lower half of the screen; India is above it.
      if (start) return { right: 0, bottom: Math.round(page.clientHeight * (innerWidth < 760 ? 0.56 : 0.58)) };
      if (!side) return { right: 0, bottom: 0 };
      return innerWidth < 760 ? { right: 0, bottom: Math.round(page.clientHeight * 0.6) } : { right: side.offsetWidth, bottom: 0 };
    },
  }), [up, home, fly, whole, start]);
  const move = (next: Town) => {
    choose(next);
    setLanguage(next.lang.slice(0, 2), next);
  };

  // The panel: open at the start unless it was folded, folded to its strip while a search runs. On a phone, a drawer.
  const phone = usePhone();
  const folding = useFolded();
  const [peek, setPeek] = useState(false);
  if (!running && peek) setPeek(false);
  const folded = running ? !peek : folding;
  const fold = (next: boolean) => (running ? setPeek(!next) : setFolded(next));
  const [drawer, setDrawer] = useState(false);
  const live10 = useShown("live");
  const recorded10 = useShown("recorded");
  // A record is read afterwards: English under each line unless it was turned off, as for recordings.
  const english = recorded10.as !== "original";
  const setEnglish = (on: boolean) => {
    for (const s of [live10, recorded10]) s.choose(on ? (s.as === "original" ? "both" : s.as) : "original");
  };
  const fresh = () => {
    if (running) leave();
    setFallback(null);
    const url = new URL(location.href);
    if (url.searchParams.has("again")) {
      url.searchParams.delete("again");
      url.searchParams.delete("fallback");
      history.replaceState(history.state, "", url);
    }
    if (fallback || access.status === "invite_cap") void access.refresh();
    setTape(null);
    setLost(false);
    setWanted((w) => ({ ...w, text: "", source: undefined }));
    setPage("ask");
  };

  // See everything: this search, or one from the list, read from its events.
  const [record, setRecord] = useState<{ events: readonly RunEvent[] | null; voices?: Voices | null | undefined; lost?: boolean } | null>(null);
  const opening = useRef(0);
  const recordOf = (one: Kept) => {
    const ask = ++opening.current;
    if (one.events) return setRecord({ events: one.events });
    if (!one.recording) return setRecord({ events: [] });
    setRecord({ events: null });
    const voiced = recordings.some((r) => r.id === one.recording && r.voiced);
    fetchRecording(one.recording, voiced)
      .then((got) => { if (opening.current === ask) setRecord({ events: got.events, voices: got.voices }); })
      .catch(() => { if (opening.current === ask) setRecord({ events: null, lost: true }); });
  };
  const closeRecord = useCallback(() => {
    opening.current++;
    setRecord(null);
  }, []);

  // Real shops call real shops near the place, so it must be one the buyer chose: the picker opens by itself until then.
  const where = <Place farther={preview?.shops.length === 0} ask={real && !mine} mode={mode} chosen={mine} town={town} onChoose={move} t={t} />;
  const panel = (
    <Panel
      folded={folded} onFold={fold} phone={phone ? { open: drawer, onClose: () => setDrawer(false) } : null}
      onNew={fresh} onOpen={open} onRecord={recordOf} onWatch={(id) => void watch(id)} recordings={recordings}
      settings={{
        town, speaks: wanted.speaks, spoken: spokenAt(town), onSpeaks: speaks => setLanguage(speaks),
        english, onEnglish: setEnglish, sound: sound.wanted, onSound: (on) => (on ? sound.listen() : sound.mute()),
      }}
      t={t}
    />
  );

  return (
    <main
      ref={app} lang={lang} className={css.app} data-stage={showing} data-notice={notice || undefined} data-start={(start && !selection) || undefined} data-folded={folded || undefined}
      data-sky={up || undefined} data-whole={whole || undefined} data-paused={tape && running && !playing && going && stage !== "gate" ? "" : undefined}
    >
      {!phone && <div className={css.side}>{panel}</div>}
      {phone && panel}
      <section className={css.map}>
        <TownView
          real={selection} looking={real && looking && !selection} state={state} speaking={speaking} loud={loud} frame={frame} held={running && stage === "gate"} still={false} hero picture="work" sky={sky} onArrive={land}
          wide={running && (tape ? tape.events.some((e) => e.type === "proposal.raised") : calling)}
          area={area && town.place ? { id: town.id, map: area.map } : undefined} pins={pins} t={t}
        />
        <div className={css.shade} aria-hidden="true" />
        <header data-over-map className={css.top}>
          {phone && (
            <button type="button" className={css.menu} aria-label={t("panel.menu")} aria-expanded={drawer} onClick={() => setDrawer(true)}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 6h14M3 10h14M3 14h14" /></svg>
            </button>
          )}
          {phone && <Link href="/" className={css.brand} aria-label={t("nav.home")}><Logo name={t("brand")} /></Link>}
          {notice && <div className={css.notice}>
            <span>{t("unified.notice")}</span>
            {access.status === "waiting" ? <button type="button" onClick={access.recover}>{t("unified.status")}</button>
              : <Link href="/waitlist">{t("access.ask")}</Link>}
          </div>}
        </header>
        {selection && <OnlineShops shops={selection.online} t={t} />}
        <MapCredit className={css.credit} night={whole} buildings={!(town.place && home === town)} />
      </section>
      {start ? (
        <div ref={column} className={selection ? css.choose : css.start} tabIndex={-1}>
          <Ask wanted={wanted} onChange={setWanted} onFind={find} town={town} choice={towns.length > 1} problem={lost ? { kind: "recording" } : live.problem} recordings={recordings} onWatch={(id) => void watch(id)} t={t}
            where={where} access={access} fallback={fallback} placed={mine}
            status={town.place && !real ? <AreaNote around={around} mode={mode} place={town.from} t={t} /> : undefined}
            waiting={town.place && !area ? { note: AREA_NOTE } : undefined}
            real={real ? { onPreview: setPreview, onLooking: setLooking, placed: mine, shops: area?.real } : undefined} />
        </div>
      ) : (
        <div ref={column} className={css.column} tabIndex={-1}>
          <nav className={css.bar}>
            {going ? <button type="button" onClick={() => { leave(); setPage("ask"); }}>{t("app.stop")}</button>
              : <button type="button" onClick={back}>{t("app.new")}</button>}
            {!tape && going && live.levels && (
              <button type="button" onClick={() => (live.muffled ? live.unmuffle() : live.mute(!live.muted))}>{t(live.muffled || live.muted ? "try.sound" : "app.mute")}</button>
            )}
            {going && voices && <SoundSwitch {...{ sound, clock, levels, t }} failed={replay.soundless} onRetry={replay.retry} onListen={() => { if (!playing && stage === "live") setPlaying(true); }} />}
          </nav>
          <RunPage
            run={run} stage={stage} onChange={back} onAgain={back} onRecord={() => setRecord({ events: state.events, voices })} t={t}
            tell={tape ? undefined : <Tell t={t} />}
            honest={{ plan: t(demo ? "app.demo.plan" : "recorded"), live: t(demo ? "app.demo.live" : "recorded"), result: you ? t("app.demo.you", { shop: shopName(you.shop, lang) }) : t(demo ? "app.demo" : "recorded") }}
          />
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
      )}
      {record && <Record events={record.events} lost={record.lost} voices={record.voices} english={english} onBack={closeRecord} t={t} />}
    </main>
  );
}

/** How far the chosen place is: loading, couldn't, or what the demo there is. */
/** What just happened, for whoever can't see the map: the call and its status, then its answer. */
function news(state: RunState, t: ReturnType<typeof translator>): string {
  const call = state.calls.at(-1);
  const lead = state.leads.find((l) => l.lead_id === call?.lead_id);
  if (!call || !lead || state.summary) return state.summary ? (t.lang === "en" ? state.summary.text_en : state.summary.text) : "";
  const verdict = state.verdicts[lead.lead_id];
  const said = verdict?.call_id === call.call_id ? t(`verdict.${answerOf(state, lead)}`) : t(`status.${call.status ?? "dialing"}`);
  return `${shopName(lead.shop, t.lang)}: ${said}`;
}

/** How many of `n` are lit: one more every 140 ms, all at once for anybody who asked for less motion. */
function useReveal(n: number) {
  const [lit, setLit] = useState(0);
  useEffect(() => {
    if (n === 0) return setLit(0);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setLit(n);
    setLit(0);
    let i = 0;
    const timer = setInterval(() => {
      i += 1;
      setLit(i);
      if (i >= n) clearInterval(timer);
    }, 140);
    return () => clearInterval(timer);
  }, [n]);
  return lit;
}
