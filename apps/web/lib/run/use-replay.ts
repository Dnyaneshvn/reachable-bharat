"use client";

import { openProposal, reduce, reduceAll, type RunEvent, type RunState } from "@reachable/run";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RunClock } from "./clock.ts";
import type { Levels } from "./levels.ts";
import type { Moment } from "./moments.ts";
import { useVoice } from "./use-voice.ts";
import { steady, voicePace, type Voices } from "./voices.ts";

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
  /** The voices as measured, while they are on. */
  levels: Levels | undefined;
  /** The sound is on and this call's didn't load. */
  soundless: boolean;
  /** Try to load it again. */
  retry(): void;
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
  /** The run's voices. Its events have to be on their clock (`withVoices`). */
  voices?: Voices | null;
  /** Let them be heard. */
  sound?: boolean;
  /** They are wanted but the browser still blocks them: fetch them, so they start at the first press. */
  soon?: boolean;
}

const time = (e: RunEvent | undefined) => (e ? Date.parse(e.at) : Infinity);
const LOOP_AFTER_MS = 6000;

export function useReplay(events: readonly RunEvent[], { moment, speed, still, waits = false, each = false, loop = false, voices = null, sound = false, soon = false }: Options): Replay {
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
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** What is still to come, while it runs. */
  const rest = useRef<readonly RunEvent[]>([]);
  const holding = useRef(false);
  const again = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const waiting = useRef(waits);
  const restartRef = useRef(() => {});
  // Read when the run ends. As a dependency it would start the run over.
  const loops = useRef(loop);
  useEffect(() => { loops.current = loop; });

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
    clearTimeout(timer.current);
    rest.current = [];
    clock.set({ running: false });
  }, [clock]);

  /** Waits for the next event, by the clock: how long that takes depends on its pace. */
  const wait = useCallback(() => {
    clearTimeout(timer.current);
    const [event] = rest.current;
    if (!event) return;
    timer.current = setTimeout(() => {
      rest.current = rest.current.slice(1);
      clock.expect(time(rest.current[0]));
      // The recording holds the original buyer's answer. This viewer gets to give their own.
      if (event.type === "proposal.raised") halt();
      show(reduce(now.current, event));
      if (rest.current.length > 0) return wait();
      if (event.type === "proposal.raised") return;
      setPlayingState(false);
      again.current = setTimeout(() => { if (loops.current) restartRef.current(); }, LOOP_AFTER_MS);
    }, clock.until(time(event)));
  }, [clock, halt, setPlayingState, show]);

  /** Plays on from the clock's position. `prompt` skips the wait before the first event. */
  const run = useCallback((prompt = false) => {
    halt();
    if (holding.current) return;
    const last = now.current.events.at(-1)?.seq ?? 0;
    const left = events.filter((e) => e.seq > last);
    if (left.length === 0) return;
    rest.current = left;
    clock.mark(prompt ? time(left[0]) : clock.now(), time(left[0]));
    clock.set({ running: true });
    wait();
  }, [clock, events, halt, wait]);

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

  const seek = useCallback((at: number) => {
    halt();
    const past = events.filter((e) => time(e) <= at);
    clock.mark(at);
    show(reduceAll(past));
    if (wanted.current && past.length < events.length && !openProposal(now.current)) run();
  }, [clock, events, halt, run, show]);

  // Sound that comes on in the middle of a sentence says that sentence from its start. Nothing before it is played again.
  // Before `useVoice`, or a scrap of the middle would be heard first.
  const heard = useRef(sound);
  useEffect(() => {
    const woke = sound && !heard.current;
    heard.current = sound;
    if (!woke || !wanted.current || !voices) return;
    const at = clock.now();
    const span = [...voices.calls.values()].flatMap((c) => c.turns).find((s) => s.voiced && at > s.from && at < s.to);
    if (span) seek(span.from);
  }, [sound, voices, clock, seek]);

  const voice = useVoice({ voices, on: sound, soon, state, clock, playing });
  const aloud = sound && !voice.failed;
  useEffect(() => {
    clock.set({ pace: voices && aloud ? voicePace(voices, speed) : steady(speed) });
    wait();
  }, [clock, speed, voices, aloud, wait]);

  // The words of a call don't start without its sound, if that is only a moment away.
  const { held } = voice;
  useEffect(() => {
    if (holding.current === held) return;
    holding.current = held;
    if (held) halt();
    else if (wanted.current && !openProposal(now.current)) run();
  }, [held, halt, run]);

  const setPlaying = useCallback((next: boolean) => {
    if (next) waiting.current = false;
    if (next && now.current.ended) return restart();
    setPlayingState(next);
    if (!next) halt();
    else if (!openProposal(now.current)) run();
  }, [halt, restart, run, setPlayingState]);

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

  return { state, clock, playing, done: state.ended !== null, setPlaying, restart, seek, answer, recorded, levels: voice.levels, soundless: voice.failed, retry: voice.retry };
}
