"use client";

import { openProposal, play, reduce, reduceAll, type Player, type RunEvent, type RunState } from "@reachable/run";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RunClock } from "./clock.ts";
import type { Moment } from "./moments.ts";

export interface Replay {
  state: RunState;
  clock: RunClock;
  playing: boolean;
  /** The last event has been played. */
  done: boolean;
  setPlaying(playing: boolean): void;
  restart(): void;
  /** Go to a time in the recording, in ms since the epoch. */
  seek(at: number): void;
  /** The viewer's answer to the open proposal. Nothing moves until this is called. */
  answer(accepted: boolean): void;
  /** What the recorded buyer answered, while a proposal is open. */
  recorded: boolean | null;
}

interface Options {
  moment: Moment;
  speed: number;
  /** Hold on the moment's best event and never start. */
  still: boolean;
  /** Open, but don't start until `setPlaying(true)`. Read once. */
  waits?: boolean;
  /** Read `waits` again for every recording, not only for the first. */
  each?: boolean;
  /** Start again a while after the run ends. */
  loop?: boolean;
}

const time = (e: RunEvent | undefined) => (e ? Date.parse(e.at) : Infinity);
const LOOP_AFTER_MS = 6000;

export function useReplay(events: readonly RunEvent[], { moment, speed, still, waits = false, each = false, loop = false }: Options): Replay {
  const opening = useMemo(
    () => reduceAll(events.slice(0, still ? moment.best + 1 : moment.from)),
    [events, moment, still],
  );
  const [state, setState] = useState(opening);
  const [playing, showPlaying] = useState(!still && !waits);
  // What was last asked for, readable at once: a pause and a seek can come in the same breath.
  const wanted = useRef(!still && !waits);
  const [clock] = useState(() => new RunClock());
  const now = useRef(opening);
  const player = useRef<Player | null>(null);
  const speedNow = useRef(speed);
  const again = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const waiting = useRef(waits);
  const restartRef = useRef(() => {});

  const show = useCallback((next: RunState) => {
    now.current = next;
    setState(next);
  }, []);

  const setPlayingState = useCallback((next: boolean) => {
    wanted.current = next;
    showPlaying(next);
  }, []);

  const halt = useCallback(() => {
    clearTimeout(again.current);
    player.current?.stop();
    player.current = null;
    clock.set({ running: false });
  }, [clock]);

  /** Plays on from the clock's position. `prompt` skips the wait before the first event. */
  const run = useCallback((prompt = false) => {
    halt();
    const last = now.current.events.at(-1)?.seq ?? 0;
    const rest = events.filter((e) => e.seq > last);
    const [first] = rest;
    if (!first) return;
    clock.mark(clock.now(), time(first));
    clock.set({ running: true });
    // `play` starts on its first event at once. Mid-gap, a cue at the current time keeps the rest of the gap.
    const cue = { ...first, seq: first.seq - 0.5, at: new Date(clock.now()).toISOString() };
    player.current = play(prompt ? rest : [cue, ...rest], {
      speed: speedNow.current,
      onEvent(event) {
        if (event.seq === cue.seq) return;
        clock.mark(time(event), time(rest[rest.indexOf(event) + 1]));
        // The recording holds the original buyer's answer. This viewer gets to give their own.
        if (event.type === "proposal.raised") halt();
        show(reduce(now.current, event));
      },
      onEnd() {
        setPlayingState(false);
        if (loop) again.current = setTimeout(() => restartRef.current(), LOOP_AFTER_MS);
      },
    });
  }, [clock, events, halt, loop, setPlayingState, show]);

  const restart = useCallback(() => {
    halt();
    clock.mark(time(opening.events.at(-1) ?? events[0]));
    show(opening);
    const goes = !still && !waiting.current;
    setPlayingState(goes);
    if (goes) run();
  }, [clock, events, halt, opening, run, setPlayingState, show, still]);
  restartRef.current = restart;

  useEffect(() => {
    if (each) waiting.current = waits;
    restart();
    return halt;
  }, [restart, halt, each, waits]);

  useEffect(() => {
    speedNow.current = speed;
    clock.set({ speed });
    player.current?.setSpeed(speed);
  }, [clock, speed]);

  const setPlaying = useCallback((next: boolean) => {
    if (next) waiting.current = false;
    if (next && now.current.ended) return restart();
    setPlayingState(next);
    if (!next) halt();
    else if (!openProposal(now.current)) run();
  }, [halt, restart, run, setPlayingState]);

  const seek = useCallback((at: number) => {
    halt();
    const past = events.filter((e) => time(e) <= at);
    clock.mark(at);
    show(reduceAll(past));
    if (wanted.current && past.length < events.length && !openProposal(now.current)) run();
  }, [clock, events, halt, run, show]);

  const open = openProposal(state);
  const recorded = useMemo(() => {
    const said = open && events.find((e) => e.type === "proposal.answered" && e.proposal_id === open.proposal_id);
    return said?.type === "proposal.answered" ? said.accepted : null;
  }, [events, open]);

  const answer = useCallback((accepted: boolean) => {
    if (!open) return;
    if (accepted === recorded) {
      setPlayingState(true);
      run(true);
      return;
    }
    // Nothing was recorded past the other answer. A "no" needs nothing more; a "yes" can't be shown.
    if (accepted) return;
    const said = { v: 1, run: open.run, at: open.at } as const;
    show(reduceAll([
      { ...said, seq: open.seq + 1, type: "proposal.answered", proposal_id: open.proposal_id, accepted: false },
      { ...said, seq: open.seq + 2, type: "run.ended", reason: "declined" },
    ], now.current));
    setPlayingState(false);
  }, [open, recorded, run, setPlayingState, show]);

  return { state, clock, playing, done: state.ended !== null, setPlaying, restart, seek, answer, recorded };
}
