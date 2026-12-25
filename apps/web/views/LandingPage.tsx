"use client";

import type { RunEvent } from "@reachable/run";
import { useMemo } from "react";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { landingMoment } from "@/lib/run/moments.ts";
import { useReplay } from "@/lib/run/use-replay.ts";
import { Landing } from "./Landing.tsx";
import css from "./LandingPage.module.css";

export function LandingPage({ events }: { events: RunEvent[] }) {
  const [lang, setLang] = useLang();
  const moment = useMemo(() => landingMoment(events), [events]);
  const replay = useReplay(events, { moment, speed: 1, still: false, loop: true });
  return <div className={css.page}><Landing {...{ replay, lang, setLang }} /></div>;
}
