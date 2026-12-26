"use client";

import type { RunEvent } from "@reachable/run";
import { useMemo, useState } from "react";
import { Button } from "@/components/Button.tsx";
import { Transcript } from "@/components/Transcript.tsx";
import { Waveforms } from "@/components/Waveforms.tsx";
import type { Translate } from "@/lib/i18n/index.ts";
import { useReplay } from "@/lib/run/use-replay.ts";
import css from "./Listen.module.css";

/** Plays one finished call back, word for word, at the pace it was said. Nothing for a call nobody answered. */
export function Listen({ events, callId, shop, t }: { events: readonly RunEvent[]; callId: string; shop: string; t: Translate }) {
  const [open, setOpen] = useState(false);
  const said = events.some((e) => e.type === "call.turn" && e.call_id === callId);
  if (!said) return null;
  return (
    <div className={css.listen}>
      <button type="button" aria-expanded={open} aria-label={open ? undefined : t("app.listen.to", { shop })} className={css.open} onClick={() => setOpen(!open)}>
        {t(open ? "app.listen.close" : "app.listen")}
      </button>
      {open && <Playback {...{ events, callId, t }} />}
    </div>
  );
}

function Playback({ events, callId, t }: { events: readonly RunEvent[]; callId: string; t: Translate }) {
  const { only, moment } = useMemo(() => {
    const mine = (e: RunEvent) => "call_id" in e && e.call_id === callId;
    const end = events.findIndex((e) => e.type === "call.ended" && mine(e));
    const only = events.slice(0, end === -1 ? undefined : end + 1);
    // From the moment somebody picked up: the ringing was heard once already.
    const from = Math.max(0, only.findIndex((e) => e.type === "call.turn" && mine(e)));
    return { only, moment: { from, best: from } };
  }, [events, callId]);
  const { state, clock, playing, setPlaying, restart } = useReplay(only, { moment, speed: 1, still: false });
  const call = state.calls.find((c) => c.call_id === callId);
  if (!call) return null;
  return (
    <div className={css.playback} data-paused={playing || call.ended ? undefined : ""}>
      <Waveforms events={state.events} call={call} clock={clock} playing={playing} t={t} />
      <div className={css.talk}><Transcript events={state.events} call={call} clock={clock} t={t} /></div>
      <div className={css.act}>
        {call.ended ? <Button look="plain" onClick={restart}>{t("app.listen.again")}</Button>
          : <Button look="plain" onClick={() => setPlaying(!playing)}>{t(playing ? "lab.pause" : "lab.play")}</Button>}
        <p>{t("app.listen.note")}</p>
      </div>
    </div>
  );
}
