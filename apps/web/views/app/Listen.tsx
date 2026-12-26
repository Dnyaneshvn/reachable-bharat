"use client";

import type { RunEvent } from "@reachable/run";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/Button.tsx";
import { SoundSwitch } from "@/components/SoundSwitch.tsx";
import { ShownAs } from "@/components/ShownAs.tsx";
import { Transcript } from "@/components/Transcript.tsx";
import { VoiceNote } from "@/components/VoiceNote.tsx";
import { Waveforms } from "@/components/Waveforms.tsx";
import type { ShownChoice } from "@/lib/app/shown.ts";
import type { Translate } from "@/lib/i18n/index.ts";
import { openSound, useSound } from "@/lib/run/sound.ts";
import { useReplay } from "@/lib/run/use-replay.ts";
import type { Voices } from "@/lib/run/voices.ts";
import css from "./Listen.module.css";

interface Call {
  events: readonly RunEvent[];
  callId: string;
  voices?: Voices | null | undefined;
  /** What its lines are shown in, if there is a choice. */
  shown?: ShownChoice | undefined;
  t: Translate;
}

/** Plays one finished call back at the pace it was said: aloud if it has voices, else word for word. Nothing for a call nobody answered. */
export function Listen({ shop, ...call }: Call & { shop: string }) {
  const { events, callId, voices, t } = call;
  const [open, setOpen] = useState(false);
  const { can } = useSound();
  const said = events.some((e) => e.type === "call.turn" && e.call_id === callId);
  if (!said) return null;
  const toggle = () => {
    // "Listen" is asking for sound, whatever the page's own switch says.
    if (!open && can && voices?.calls.get(callId)?.urls.length) openSound();
    setOpen(!open);
  };
  return (
    <div className={css.listen}>
      <button type="button" aria-expanded={open} aria-label={open ? undefined : t("app.listen.to", { shop })} className={css.open} onClick={toggle}>
        {t(open ? "app.listen.close" : "app.listen")}
      </button>
      {open && <Playback {...call} />}
    </div>
  );
}

/** Whichever call is playing. Two at once can't be understood. */
let quiet: (() => void) | null = null;

export function Playback({ events, callId, voices, shown, t }: Call) {
  const { only, moment } = useMemo(() => {
    const mine = (e: RunEvent) => "call_id" in e && e.call_id === callId;
    const end = events.findIndex((e) => e.type === "call.ended" && mine(e));
    const only = events.slice(0, end === -1 ? undefined : end + 1);
    // From the moment somebody picked up: the ringing was heard once already.
    const from = Math.max(0, only.findIndex((e) => e.type === "call.turn" && mine(e)));
    return { only, moment: { from, best: from } };
  }, [events, callId]);
  const speaker = useSound();
  const has = speaker.can && Boolean(voices?.calls.get(callId)?.urls.length);
  // Opening it asked for sound, muted or not. All that can be in the way is the browser.
  const sound = has && speaker.open;
  const { state, clock, playing, setPlaying, restart, levels, soundless, retry } = useReplay(only, { moment, speed: 1, still: false, voices: voices ?? null, sound, soon: has });
  useEffect(() => {
    if (!playing) return;
    const stop = () => setPlaying(false);
    quiet?.();
    quiet = stop;
    return () => { if (quiet === stop) quiet = null; };
  }, [playing, setPlaying]);
  const call = state.calls.find((c) => c.call_id === callId);
  if (!call) return null;
  return (
    <div className={css.playback} data-paused={playing || call.ended ? undefined : ""}>
      <Waveforms {...{ events: state.events, call, clock, playing, levels, voices, t }} />
      {shown && <ShownAs shown={shown} t={t} />}
      <div className={css.talk}><Transcript {...{ events: state.events, call, clock, voices, t }} shown={shown?.as} settled sound={sound && !soundless} /></div>
      <div className={css.act}>
        {call.ended ? <Button look="plain" onClick={restart}>{t("app.listen.again")}</Button>
          : <Button look="plain" onClick={() => setPlaying(!playing)}>{t(playing ? "lab.pause" : "lab.play")}</Button>}
        {has && (!sound || soundless) && <SoundSwitch {...{ clock, levels, t }} sound={{ ...speaker, on: sound }} failed={soundless} onRetry={retry} onListen={() => { if (!playing) setPlaying(true); }} />}
        {has ? <VoiceNote call={voices?.calls.get(callId)} failed={soundless} t={t} /> : <p>{t("app.listen.note")}</p>}
      </div>
    </div>
  );
}
