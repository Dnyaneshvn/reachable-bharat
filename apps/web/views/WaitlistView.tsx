"use client";

import Link from "next/link";
import { useState } from "react";
import { translator, type Translate } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { NightHero } from "./NightHero.tsx";
import { AccessForm, type Joined } from "./app/AccessForm.tsx";
import { StatusLink } from "./app/ShopRequest.tsx";
import { HearCall } from "./home/HearCall.tsx";
import css from "./WaitlistView.module.css";

const products = ["Saaras v4", "Bulbul v4 Flash", "Sarvam 105B", "Sarvam Prism", "Mayura", "Dictate", "Document AI", "Token Factory", "Voice Agents", "Content Studio"];
const share = encodeURIComponent("Reachable phones local shops for you, in their language. Join the waitlist: https://reachable-bharat.vercel.app/waitlist");

export function JoinedNote({ joined, t }: { joined: Joined; t: Translate }) {
  const position = joined.position;
  return <div className={css.result} role="status">
    <h1>{t("access.waiting")}</h1>
    {typeof position === "number" && Number.isSafeInteger(position) && position > 0 &&
      <p className={css.position}>{t("wait.position", { position })}</p>}
    <p className={css.intro}>{t(joined.saved ? "access.sent" : "wait.noStorage")}</p>
    <StatusLink url={joined.status_url} t={t} hint={t("access.keep")} />
    <div className={css.share}>
      <p>{t("wait.tell")}</p>
      <a href={`https://wa.me/?text=${share}`} rel="noreferrer" target="_blank">WhatsApp ↗</a>
      <a href={`https://twitter.com/intent/tweet?text=${share}`} rel="noreferrer" target="_blank">X ↗</a>
    </div>
  </div>;
}

export function WaitlistView() {
  const [lang, setLang] = useLang();
  const t = translator(lang);
  const [joined, setJoined] = useState<Joined | null>(null);
  return <main className={css.page} lang={lang}>
    <NightHero t={t} setLang={setLang} place={joined?.place ?? ""}>
      {joined ? <JoinedNote joined={joined} t={t} /> : <>
        <h1>{t("wait.head")}</h1>
        <p className={css.intro}>{t("wait.intro")}</p>
        <AccessForm t={t} onJoined={setJoined} />
        <p className={css.review}>{t("wait.review")}</p>
      </>}
    </NightHero>
    <div className={css.proof}>
      <section className={css.recording}>
        <div>
          <p className={css.tag}>{t("wait.recording")}</p>
          <h2>{t("wait.shop")}</h2>
          <p lang="en">“Yes, we have a 750W 13mm drill machine. The price is ₹2650. There are 3 pieces.”</p>
        </div>
        <HearCall t={t} demo />
      </section>
      <section>
        <h2>{t("wait.how")}</h2>
        <ol className={css.steps}>
          {(["say", "calls", "decide"] as const).map(step => <li key={step}>
            <h3>{t(`wait.${step}`)}</h3><p>{t(`wait.${step}.body`)}</p>
          </li>)}
        </ol>
      </section>
      <section><h2>{t("wait.sarvam")}</h2><p className={css.products}>{products.join(" · ")}</p></section>
      <section><Link href="/app" className={css.demo}>{t("wait.demo")} ↗</Link><p>{t("wait.simulated")}</p></section>
      <footer><a href="https://earthobservatory.nasa.gov/features/NightLights">NASA Earth Observatory · Night Lights</a></footer>
    </div>
  </main>;
}
