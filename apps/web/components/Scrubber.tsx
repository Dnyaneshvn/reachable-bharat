"use client";

import type { RunEvent, RunState } from "@reachable/run";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { Translate } from "@/lib/i18n/index.ts";
import type { Replay } from "@/lib/run/use-replay.ts";
import css from "./Scrubber.module.css";

const clockTime = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The recording as a line: each call is a stretch, coloured by its answer once that answer has been heard. */
export function Scrubber({ events, replay, t }: { events: readonly RunEvent[]; replay: Replay; t: Translate }) {
  const { clock, playing, seek, state } = replay;
  const from = Date.parse(events[0]!.at);
  const total = Date.parse(events.at(-1)!.at) - from;
  const [now, setNow] = useState(0);

  useEffect(() => {
    const look = () => setNow(Math.min(total, Math.max(0, clock.now() - from)));
    look();
    if (!playing) return;
    const timer = setInterval(look, 200);
    return () => clearInterval(timer);
  }, [clock, from, playing, state, total]);

  const calls = useMemo(() => events.flatMap((e) => {
    if (e.type !== "call.started") return [];
    const end = events.find((o) => o.type === "call.ended" && o.call_id === e.call_id) ?? events.at(-1)!;
    const at = (iso: string) => ((Date.parse(iso) - from) / total) * 100;
    return [{ id: e.call_id, lead: e.lead_id, left: at(e.at), width: at(end.at) - at(e.at) }];
  }), [events, from, total]);

  return (
    <div className={css.scrubber}>
      <div className={css.track}>
        <div aria-hidden="true" className={css.calls}>
          {calls.map((c) => (
            <i key={c.id} data-answer={answerOf(state, c.id, c.lead)} style={{ left: `${c.left}%`, width: `${c.width}%` } as CSSProperties} />
          ))}
        </div>
        <input
          type="range" min={0} max={total} step={250} value={now}
          aria-label={t("replay.position")}
          aria-valuetext={t("replay.at", { now: clockTime(now), total: clockTime(total) })}
          onChange={(e) => { const at = Number(e.target.value); setNow(at); seek(from + at); }}
        />
      </div>
      <output>{clockTime(now)} / {clockTime(total)}</output>
    </div>
  );
}

function answerOf(state: RunState, callId: string, leadId: string) {
  const v = state.verdicts[leadId];
  return v?.call_id === callId ? v.has_item : undefined;
}
