"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { Logo } from "@/components/Logo.tsx";
import type { Translate, UiLang } from "@/lib/i18n/index.ts";
import { usePlaces } from "@/lib/app/use-place.ts";
import type { At } from "@/lib/map/towns.ts";
import css from "./WaitlistView.module.css";

function Night({ place }: { place: string }) {
  const sky = useRef<HTMLCanvasElement>(null);
  const lights = useRef<HTMLCanvasElement>(null);
  const [paint, setPaint] = useState<(point: At | null) => void>();
  const found = usePlaces(place);
  const point = found.status === "found" ? found.places[0] : null;
  useEffect(() => {
    const stop = new AbortController();
    const frame = requestAnimationFrame(() => {
      import("@/scene/waitlist.ts").then(({ orbit }) => {
        if (!stop.signal.aborted) return orbit(sky.current!, lights.current!, stop.signal);
      }).then(show => {
        if (show && !stop.signal.aborted) setPaint(() => show);
      }).catch(() => { /* The poster stays in browsers without WebGL. */ });
    });
    return () => { cancelAnimationFrame(frame); stop.abort(); };
  }, []);
  useEffect(() => { paint?.(point ?? null); }, [paint, point]);
  return <div className={css.night} aria-hidden="true"><canvas ref={sky} /><canvas ref={lights} /></div>;
}

export function NightHero({ place = "", children, t, setLang }: {
  place?: string; children: ReactNode; t: Translate; setLang(lang: UiLang): void;
}) {
  return <section className={css.hero}>
    <Night place={place} />
    <div className={css.copy}>{children}</div>
    <header className={css.top}>
      <Link href="/" aria-label={t("nav.home")}><Logo name={t("brand")} /></Link>
      <LangSwitch setLang={setLang} t={t} />
    </header>
  </section>;
}
