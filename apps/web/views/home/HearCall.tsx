"use client";

import { reduceAll } from "@reachable/run";
import { useState } from "react";
import { shopName, type Translate } from "@/lib/i18n/index.ts";
import { openSound, useSound } from "@/lib/run/sound.ts";
import { fetchRecording, type VoicedRun } from "@/lib/run/voices.ts";
import { Playback } from "../app/Listen.tsx";
import css from "./HearCall.module.css";

/** The first call of the search the page opens on: the shop has no drill and names one that does. */
const RUN = "pune-budget";

/** One recorded call, heard where the page explains what a call is. Nothing is fetched until it is asked for. */
export function HearCall({ t, demo = false }: { t: Translate; demo?: boolean }) {
  const [open, setOpen] = useState(false);
  const [run, setRun] = useState<VoicedRun | null>(null);
  const [lost, setLost] = useState(false);
  const { can } = useSound();
  const toggle = () => {
    if (open) return setOpen(false);
    if (can) openSound();
    setOpen(true);
    if (run) return;
    setLost(false);
    fetchRecording(demo ? "pune-budget-v1" : RUN, true).then(setRun, (error: unknown) => {
      console.error("The recorded call could not be read.", error);
      setLost(true);
      setOpen(false);
    });
  };
  const call = run?.events.find((e) => e.type === "call.started" && (!demo || e.call_id === "call-3"));
  const shop = call?.type === "call.started" && run ? reduceAll([...run.events]).leads.find((l) => l.lead_id === call.lead_id)?.shop : undefined;
  return (
    <div className={css.hear}>
      <button type="button" aria-expanded={open} className={css.ask} onClick={toggle}>
        <svg viewBox="0 0 40 24" aria-hidden="true">{[5, 13, 20, 9, 16, 6].map((h, i) => <path key={i} d={`M${3 + i * 6.5} ${12 - h / 2}v${h}`} />)}</svg>
        {t(open ? "app.listen.close" : demo ? "wait.hear" : "how.hear")}
      </button>
      {lost && <p role="status">{t("app.trouble.recording")}</p>}
      {open && run && call?.type === "call.started" && (
        <div className={css.call}>
          {shop && <p>{t("how.hear.with", { shop: shopName(shop, t.lang) })}</p>}
          <Playback events={run.events} callId={call.call_id} voices={run.voices} t={t} />
        </div>
      )}
    </div>
  );
}
