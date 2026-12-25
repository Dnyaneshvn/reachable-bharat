"use client";

import type { RunEvent } from "@reachable/run";
import { useEffect, useMemo, useRef } from "react";
import { translator } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import type { TestLines } from "@/lib/run/lines.ts";
import { landingMoment } from "@/lib/run/moments.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import { useReplay } from "@/lib/run/use-replay.ts";
import { HowItRuns } from "./home/HowItRuns.tsx";
import { BuiltOn, Footer, HardParts, Watch, Why } from "./home/Sections.tsx";
import { useOnScreen } from "./home/use-story.ts";
import { Landing } from "./Landing.tsx";
import css from "./LandingPage.module.css";

interface Props {
  found: RunEvent[];
  widen: RunEvent[];
  lines: TestLines;
  recordings: RecordingInfo[];
}

/** The product at work, and below it, for whoever scrolls: why, how, what is hard, and what it is made of. */
export function LandingPage({ found, widen, lines, recordings }: Props) {
  const [lang, setLang] = useLang();
  const t = useMemo(() => translator(lang), [lang]);
  const moment = useMemo(() => landingMoment(found), [found]);
  const replay = useReplay(found, { moment, speed: 1, still: false, loop: true });

  // Out of sight, the first screen's run stops, and it goes on when the reader comes back.
  const hero = useRef<HTMLDivElement>(null);
  const seen = useOnScreen(hero, "0px", true);
  const was = useRef(true);
  const { setPlaying } = replay;
  useEffect(() => {
    if (was.current === seen) return;
    was.current = seen;
    setPlaying(seen);
  }, [seen, setPlaying]);

  return (
    <>
      <main>
        <div ref={hero} className={css.hero}><Landing {...{ replay, lang, setLang }} asleep={!seen} /></div>
        <Why t={t} />
        <HowItRuns {...{ found, widen, t }} />
        <HardParts lines={lines} t={t} />
        <BuiltOn lines={lines} t={t} />
        <Watch recordings={recordings} t={t} />
      </main>
      <Footer t={t} />
    </>
  );
}
