"use client";

import { openProposal, play, reduce, reduceAll, type Player, type RunEvent, type RunState } from "@reachable/run";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RunClock } from "./clock.ts";
import type { Moment } from "./moments.ts";

export interface Replay {
  state: RunState;
  clock: RunClock;
  playing: boolean;
  setPlaying(playing: boolean): void;
  restart(): void;
  /** The buyer's answer to the open proposal. Nothing moves until this is called. */
  answer(accepted: boolean): void;
}

interface Options {
  moment: Moment;
  speed: number;
  /** Hold on the moment's best event and never start. */
  still: boolean;
  /** Start again a while after the run ends. */
  loop?: boolean;
}

const time = (e: RunEvent | undefined) => (e ? Date.parse(e.at) : Infinity);
const LOOP_AFTER_MS = 6000;

export function useReplay(events: readonly RunEvent[], { moment, speed, still, loop = false }: Options): Replay {
  const opening = useMemo(
    () => reduceAll(events.slice(0, still ? moment.best + 1 : moment.from)),
    [events, moment, still],
  );
  const [state, setState] = useState(opening);
  const [playing, setPlayingState] = useState(!still);
  const [clock] = useState(() => new RunClock());
  const player = useRef<Player | null>(null);
  const speedNow = useRef(speed);
  const again = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const run = useCallback((rest: readonly RunEvent[], onEnd?: () => void) => {
    player.current?.stop();
    clock.set({ running: true });
    player.current = play(rest, {
      speed: speedNow.current,
      onEvent(event) {
        clock.mark(time(event), time(rest[rest.indexOf(event) + 1]));
        if (event.type === "proposal.raised") {
          // The recording holds the original buyer's answer. This buyer gets to give their own.
          player.current?.stop();
          clock.set({ running: false });
        }
        setState((s) => reduce(s, event));
      },
      onEnd,
    });
  }, [clock]);

  const restart = useCallback(() => {
    clearTimeout(again.current);
    player.current?.stop();
    const last = opening.events.at(-1);
    clock.set({ running: false });
    clock.mark(last ? time(last) : 0);
    setState(opening);
    setPlayingState(!still);
    if (still) return;
    run(events.slice(moment.from), () => {
      if (loop) again.current = setTimeout(restart, LOOP_AFTER_MS);
    });
  }, [clock, events, loop, moment, opening, run, still]);

  useEffect(() => {
    restart();
    return () => {
      clearTimeout(again.current);
      player.current?.stop();
    };
  }, [restart]);

  useEffect(() => {
    speedNow.current = speed;
    clock.set({ speed });
    player.current?.setSpeed(speed);
  }, [clock, speed]);

  const setPlaying = useCallback((next: boolean) => {
    setPlayingState(next);
    clock.set({ running: next });
    if (next) player.current?.resume();
    else player.current?.pause();
  }, [clock]);

  const answer = useCallback((accepted: boolean) => {
    const open = openProposal(state);
    if (!open) return;
    if (accepted) {
      setPlayingState(true);
      run(events.filter((e) => e.seq > open.seq));
      return;
    }
    // What the agent would emit. This recording's buyer said yes, so there is no line to replay.
    const said = { v: 1, run: open.run, at: open.at } as const;
    setState((s) => reduceAll([
      { ...said, seq: open.seq + 1, type: "proposal.answered", proposal_id: open.proposal_id, accepted: false },
      { ...said, seq: open.seq + 2, type: "run.ended", reason: "declined" },
    ], s));
  }, [events, run, state]);

  return { state, clock, playing, setPlaying, restart, answer };
}
