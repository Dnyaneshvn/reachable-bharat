"use client";

import { leads, reduceAll, type RunEvent } from "@reachable/run";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { townName, translator } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import type { TestLines } from "@/lib/run/lines.ts";
import { inLanguage } from "@/lib/speaks/index.ts";
import { useSpeaks } from "@/lib/speaks/use-speaks.ts";
import { match, type Town } from "@/lib/run/match.ts";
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
  found: RunEvent[];
  widen: RunEvent[];
  /** When each line of the two is heard. */
  cues: { found: Cues | null; widen: Cues | null };
  lines: TestLines;
  recordings: RecordingInfo[];
}

/** What the first screen is showing. `turn` makes asking for the same thing again start it again. */
interface Asked { what: "net" | "walker"; town: Town; turn: number }

/** The product at work, and below it, for whoever scrolls: why, how, what is hard, and what it is made of. */
export function LandingPage({ found, widen, cues, lines, recordings }: Props) {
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
  const [asked, setAsked] = useState<Asked>({ what: "net", town: "phaltan", turn: 0 });
  /** Where the camera is, or is going. */
  const [visit, setVisit] = useState<Town>("phaltan");
  const [note, setNote] = useState<{ unknown: string | null; plays: boolean; town: Town } | null>(null);

  // Each opens with a call about to go out and the ones before it already on the map. The walker's third call is the one
  // that leads out of town, so the question comes soon after it; in Baramati, the first call there.
  const { events, voices, moment } = useMemo(() => {
    const [run, said, n] = asked.what === "net" ? [found, cues.found, 1] : [widen, cues.widen, asked.town === "baramati" ? 3 : 2];
    return { ...withVoices(run, said, voicesAt(said?.run ?? "")), moment: beforeCall(run, n) };
  }, [found, widen, cues, asked]);
  const sound = useSound(voices !== null);
  // Unheard it starts over by itself. A voice that never stops talking would be a nuisance.
  const played = useReplay(events, { moment, speed: 1, still: false, waits: true, loop: !sound.on, voices, sound: sound.on, soon: sound.wanted });
  // Only what is shown changes with the language, and with the sound: the run goes on where it is.
  const heard = sound.on && !played.soundless;
  const state = useMemo(() => reduceAll(inLanguage(played.state.events, lang, heard)), [played.state.events, lang, heard]);
  const replay = { ...played, state };

  const leave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(leave.current), []);
  const onAsk = (text: string) => {
    const wish = match(text);
    clearTimeout(leave.current);
    setVisit(wish.town);
    setNote({ unknown: wish.unknown, plays: wish.plays === "net" || wish.plays === "walker", town: wish.town });
    if (wish.plays === "net" || wish.plays === "walker") {
      setAsked({ what: wish.plays, town: wish.town, turn: asked.turn + 1 });
      return;
    }
    // No recording of that: the visitor hears it asked instead, once the camera is there and the note can be read.
    const next = wish.plays === "geyser" ? "/replay/phaltan-declined" : `/try?${new URLSearchParams({ item: wish.item || text })}`;
    const flies = wish.town !== visit;
    leave.current = setTimeout(() => router.push(next), flies ? 3400 : wish.unknown ? 2200 : 0);
  };
  // One that wasn't reached, one that doesn't have it, and the one that does.
  const tried = useMemo(() => {
    const all = leads(reduceAll(found));
    return (["unknown", "no", "yes"] as const).flatMap((look): Tried[] => {
      const lead = all.find((l) => l.verdict?.has_item === look);
      return lead ? [{ seed: markSeed(lead.run, lead.shop.id), look }] : [];
    });
  }, [found]);
  const { brief } = replay.state;
  const said = note && [
    note.unknown && t("ask.nomap", { place: note.unknown }),
    note.plays && brief && t("ask.plays", { item: (lang === "en" && brief.item_en) || brief.item, place: townName(note.town === "baramati" ? "Baramati" : "Phaltan", lang) }),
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
        <div ref={hero} className={css.hero}><Landing {...{ replay, voices, sound, lang, setLang, arrived, onArrive, onAsk }} onSpeaking={setSpeaking} note={said} fall visit={visit === "baramati"} wide={asked.what === "walker" || visit === "baramati"} asleep={!seen} /></div>
        <Thread tried={tried} waiting={picked === null} onPlans={setLit}>
        <Hello landed={arrived} opening={lines.opening} {...{ picked, setSpeaks, setLang, t }} />
        <Why speaks={speaks} t={t} />
        <HowItRuns {...{ found, widen, speaks, shownIn, t }} />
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
