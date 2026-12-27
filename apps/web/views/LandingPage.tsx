"use client";

import { leads, reduceAll, type RunEvent } from "@reachable/run";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { townName, translator } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import type { TestLines } from "@/lib/run/lines.ts";
import { inLanguage } from "@/lib/speaks/index.ts";
import { useSpeaks } from "@/lib/speaks/use-speaks.ts";
import { HERO_RUNS, heroAsk, onScreen, type Place } from "@/lib/run/hero-ask.ts";
import { beforeCall } from "@/lib/run/moments.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import { useSound } from "@/lib/run/sound.ts";
import { useReplay } from "@/lib/run/use-replay.ts";
import { voicesAt, withVoices, type Cues } from "@/lib/run/voices.ts";
import { markSeed } from "@/scene/model.ts";
import { Hello } from "./home/Hello.tsx";
import { HowItRuns } from "./home/HowItRuns.tsx";
import { Pricing } from "./home/Pricing.tsx";
import { BuiltOn, Footer, HardParts, Watch, Why } from "./home/Sections.tsx";
import { ShownIn } from "./home/ShownIn.tsx";
import { Thread, type Tried } from "./home/Thread.tsx";
import { useFront, useOnScreen } from "./home/use-story.ts";
import { Landing } from "./Landing.tsx";
import css from "./LandingPage.module.css";

interface Props {
  /** A 9 watt LED bulb, found by the first shop in Narhe. */
  near: RunEvent[];
  /** A drill under ₹3,000: a referral, a shop over the limit, a question, and Katraj. The first screen opens on it. */
  budget: RunEvent[];
  /** When each line of the two is heard. */
  cues: { near: Cues | null; budget: Cues | null };
  lines: TestLines;
  recordings: RecordingInfo[];
}

/** What the first screen is showing. `turn` makes asking for the same thing again start it again. */
interface Asked { what: "bulb" | "drill"; place: Place; turn: number }
/** The parts of Pune the first screen's camera goes to. */
type Here = "narhe" | "katraj";

/** The product at work, and below it, for whoever scrolls: why, how, what is hard, and what it is made of. */
export function LandingPage({ near, budget, cues, lines, recordings }: Props) {
  const [lang, setLang] = useLang();
  const t = useMemo(() => translator(lang), [lang]);
  const [picked, setSpeaks] = useSpeaks();
  // A hello is picked before any call is in sight: by the reader, or by going past the wheel.
  const speaks = picked ?? lang;
  /** How many of the plans the light has got to. All, for whoever has no light. */
  const [lit, setLit] = useState(3);
  const router = useRouter();
  const [arrived, setArrived] = useState(false);
  const onArrive = useCallback(() => setArrived(true), []);
  const [asked, setAsked] = useState<Asked>({ what: "drill", place: "narhe", turn: 0 });
  /** Where the camera is, or is going. */
  const [visit, setVisit] = useState<Here>("narhe");
  const [note, setNote] = useState<{ unknown: string | null; plays: boolean; place: Here } | null>(null);

  // Each opens with a call about to go out and the shops already on the map. The drill from its first call, so the
  // referral is heard; in Katraj, the first call there.
  const { events, voices, moment } = useMemo(() => {
    const [run, said, n] = asked.what === "bulb" ? [near, cues.near, 0] : [budget, cues.budget, asked.place === "katraj" ? 2 : 0];
    return { ...withVoices(run, said, voicesAt(said?.run ?? "")), moment: beforeCall(run, n) };
  }, [near, budget, cues, asked]);
  const sound = useSound(voices !== null);
  // Unheard it starts over by itself. A voice that never stops talking would be a nuisance.
  const played = useReplay(events, { moment, speed: 1, still: false, waits: true, loop: !sound.on, voices, sound: sound.on, soon: sound.wanted });
  // Only what is shown changes with the language, and with the sound: the run goes on where it is.
  const heard = sound.on && !played.soundless;
  const state = useMemo(() => reduceAll(inLanguage(played.state.events, lang, heard)), [played.state.events, lang, heard]);
  const replay = { ...played, state };

  const leave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(leave.current), []);
  const onAsk = (text: string, spoken: boolean) => {
    const wish = heroAsk(text);
    clearTimeout(leave.current);
    const here = wish.place === "katraj" || wish.place === "narhe" ? wish.place : null;
    if (onScreen(wish.plays) && here) {
      setVisit(here);
      setNote({ unknown: null, plays: true, place: here });
      setAsked({ what: wish.plays, place: here, turn: asked.turn + 1 });
      return;
    }
    // Phaltan's searches have their own replays, on their own map. Anything else is searched for live, in the visitor's words,
    // so that /app hears the place too: once the camera is there, and the note can be read.
    const next = wish.plays ? `/replay/${HERO_RUNS[wish.plays]}` : `/app?${new URLSearchParams({ item: text, ...(spoken && { source: "voice" }) })}`;
    setNote(wish.unknown ? { unknown: wish.unknown, plays: false, place: visit } : null);
    if (here) setVisit(here);
    const flies = here !== null && here !== visit;
    leave.current = setTimeout(() => router.push(next), flies ? 3400 : wish.unknown ? 2200 : 0);
  };
  // The shops of the first screen's search, in the order they were called: one that doesn't have it, one over the limit,
  // and the one in Katraj that has it.
  const tried = useMemo(() => {
    const state = reduceAll(budget);
    const all = leads(state);
    return state.calls.flatMap((c): Tried[] => {
      const lead = all.find((l) => l.lead_id === c.lead_id);
      const look = lead?.verdict?.has_item;
      return lead && look ? [{ seed: markSeed(lead.run, lead.shop.id), look }] : [];
    }).slice(0, 3);
  }, [budget]);
  const { brief } = replay.state;
  const said = note && [
    note.unknown && t("ask.nomap", { place: note.unknown }),
    note.plays && brief && t("ask.plays", { item: (lang === "en" && brief.item_en) || brief.item, place: `${townName(note.place === "katraj" ? "Katraj" : "Narhe", lang)}, ${townName("Pune", lang)}` }),
  ].filter(Boolean).join(" ");

  // Out of sight, the first screen's run stops, and it goes on when the reader comes back.
  const hero = useRef<HTMLDivElement>(null);
  const seen = useOnScreen(hero, "0px", true);
  const [speaking, setSpeaking] = useState(false);
  const front = useFront();
  // It is quiet while the visitor talks: the microphone would hear it too.
  const goes = seen && arrived && front && !speaking;
  const was = useRef(false);
  const { setPlaying } = replay;
  useEffect(() => {
    if (was.current === goes) return;
    was.current = goes;
    setPlaying(goes);
  }, [goes, setPlaying]);

  const shownIn = <ShownIn {...{ speaks, setSpeaks, t }} />;

  return (
    <>
      <main>
        <div ref={hero} className={css.hero}><Landing {...{ replay, voices, sound, lang, setLang, arrived, onArrive, onAsk }} onSpeaking={setSpeaking} note={said} fall visit={visit === "katraj"} wide={asked.what === "drill"} asleep={!seen} /></div>
        <Thread tried={tried} waiting={picked === null} onPlans={setLit}>
        <Hello landed={arrived} opening={lines.opening} {...{ picked, setSpeaks, setLang, t }} />
        <Why speaks={speaks} t={t} />
        <HowItRuns {...{ budget, speaks, shownIn, t }} />
        <HardParts {...{ lines, speaks, shownIn, t }} />
        <BuiltOn {...{ lines, speaks, shownIn, t }} />
        <Pricing lit={lit} t={t} />
        <Watch recordings={recordings} t={t} />
        </Thread>
      </main>
      <Footer setLang={setLang} t={t} />
    </>
  );
}
