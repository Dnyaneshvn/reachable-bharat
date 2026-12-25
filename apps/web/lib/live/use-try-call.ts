"use client";

import { initialState, reduce, type RunEvent, type RunState } from "@reachable/run";
import type { Room } from "livekit-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { LiveClock } from "@/lib/run/clock.ts";
import { LevelTape } from "@/lib/run/levels.ts";
import { ApiProblem, runEvents, startTry } from "./api.ts";
import { Meter } from "./meter.ts";

export type TryStatus = "idle" | "asking" | "connecting" | "ringing" | "live" | "judging" | "done";
export type TryProblem =
  | { kind: "mic" | "nomic" | "offline" | "silent" | "lost" }
  | { kind: "busy"; minutes: number };

const TOPIC = "run-events";
/** The agent should ring within this of us joining the room. */
const RING_WITHIN_MS = 20_000;
/** After hanging up, how long the verdict gets to arrive. */
const JUDGE_WITHIN_MS = 15_000;
const POLL_MS = 700;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Everything one call holds open. Closing it twice is fine. */
class Session {
  open = true;
  hungUp = false;
  runId = "";
  state: RunState = initialState();
  room: Room | null = null;
  mic: MediaStreamTrack | null = null;
  meter: Meter | null = null;
  audio: HTMLMediaElement[] = [];
  /** Publishes the microphone. To the agent, that is the shopkeeper picking up. */
  pickUp: (() => Promise<unknown>) | null = null;
  ring: ReturnType<typeof setTimeout> | undefined;

  /** Lets go of the microphone and the room. The run can still be read after this. */
  leave() {
    clearTimeout(this.ring);
    this.mic?.stop();
    this.meter?.close();
    this.meter = null;
    for (const el of this.audio) el.remove();
    this.audio = [];
    this.pickUp = null;
    const { room } = this;
    this.room = null;
    void room?.disconnect();
  }
}

/** One call from the agent to this browser, from asking for the microphone to the verdict. */
export function useTryCall() {
  const [status, setStatus] = useState<TryStatus>("idle");
  const [problem, setProblem] = useState<TryProblem | null>(null);
  const [state, setState] = useState<RunState>(initialState);
  const [levels, setLevels] = useState<LevelTape | null>(null);
  const [muffled, setMuffled] = useState(false);
  const [clock, setClock] = useState(() => new LiveClock());
  const session = useRef<Session | null>(null);
  const ending = useRef<() => Promise<void>>(async () => {});

  const stop = useCallback((s: Session, next: TryStatus, why: TryProblem | null = null) => {
    if (!s.open) return;
    s.open = false;
    s.leave();
    setStatus(next);
    setProblem(why);
    setMuffled(false);
  }, []);

  useEffect(() => () => {
    const s = session.current;
    if (!s) return;
    s.open = false;
    s.leave();
  }, []);

  const start = useCallback(async ({ lang, item }: { lang: string; item: string }) => {
    if (session.current?.open) return;
    const s = new Session();
    session.current = s;
    const time = new LiveClock();
    const tape = new LevelTape();
    setClock(time);
    setLevels(tape);
    setState(s.state);
    setProblem(null);
    setStatus("asking");

    const take = (events: readonly RunEvent[], late = false) => {
      if (!s.open) return;
      for (const event of events) {
        if (event.run !== s.runId) continue;
        // Fetched events are old by the time they get here and say nothing about the clocks.
        if (!late) time.heard(Date.parse(event.at));
        if (event.type === "call.started") clearTimeout(s.ring);
        // The call is over: stop listening at once, whatever else is still to come.
        if (event.type === "call.ended") s.mic?.stop();
        s.state = reduce(s.state, event);
      }
      setState(s.state);
      if (s.state.ended) stop(s, "done");
      else if (s.state.calls.at(-1)?.ended) setStatus("judging");
    };
    const catchUp = async () => {
      take(await runEvents(s.runId, s.state.events.at(-1)?.seq), true);
    };
    /** The room is gone. The agent still writes the ending; read it from the API. */
    const readEnding = async () => {
      setStatus("judging");
      const until = Date.now() + JUDGE_WITHIN_MS;
      while (s.open && Date.now() < until) {
        await catchUp().catch(() => {});
        if (s.open) await wait(POLL_MS);
      }
      stop(s, "done", s.hungUp ? null : { kind: "lost" });
    };
    ending.current = readEnding;

    try {
      if (!navigator.mediaDevices?.getUserMedia) return stop(s, "idle", { kind: "nomic" });
      s.meter = new Meter(tape, () => time.now());
      const [{ Room, RoomEvent, Track }, stream] = await Promise.all([
        import("livekit-client"),
        navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }),
      ]);
      const mic = stream.getAudioTracks()[0] ?? null;
      s.mic = mic;
      if (!s.open || !mic) {
        mic?.stop();
        return stop(s, "idle", { kind: "nomic" });
      }
      setStatus("connecting");
      const made = await startTry({ lang, ...(item && { item }) });
      if (!s.open) return;
      s.runId = made.run_id;

      const room = new Room();
      s.room = room;
      room
        .on(RoomEvent.DataReceived, (payload, _from, _kind, topic) => {
          if (topic !== TOPIC) return;
          try {
            take([JSON.parse(new TextDecoder().decode(payload)) as RunEvent]);
          } catch (error) {
            console.error("An event could not be read.", error);
          }
        })
        .on(RoomEvent.TrackSubscribed, (track) => {
          if (track.kind !== Track.Kind.Audio) return;
          const el = track.attach();
          el.hidden = true;
          document.body.append(el);
          s.audio.push(el);
          s.meter?.listen("agent", track.mediaStreamTrack);
        })
        .on(RoomEvent.AudioPlaybackStatusChanged, () => setMuffled(!room.canPlaybackAudio))
        .on(RoomEvent.Reconnected, () => void catchUp().catch(() => {}))
        .on(RoomEvent.Disconnected, () => {
          // Ours if `room` was already let go.
          if (!s.open || s.room !== room) return;
          s.leave();
          void readEnding();
        });
      s.ring = setTimeout(() => stop(s, "idle", { kind: "silent" }), RING_WITHIN_MS);
      await room.connect(made.live.url, made.live.token);
      if (!s.open || s.room !== room) return;
      s.pickUp = () => room.localParticipant.publishTrack(mic, { source: Track.Source.Microphone });
      setStatus((now) => (now === "connecting" ? "ringing" : now));
      // Listening first, then the backlog: nothing falls in between, and the reducer drops duplicates.
      await catchUp().catch(() => {});
    } catch (error) {
      // Hanging up can cut the connection attempt short. That is not a fault, and the ending is being read.
      if (s.hungUp) return;
      stop(s, "idle", explain(error));
    }
  }, [stop]);

  /** The microphone was allowed before the phone rang, but nothing is sent until this. */
  const answer = useCallback(() => {
    const s = session.current;
    const pickUp = s?.pickUp;
    if (!s?.open || !s.mic || !pickUp) return;
    s.pickUp = null;
    s.meter?.listen("shop", s.mic);
    setStatus("live");
    pickUp().catch((error: unknown) => {
      if (!s.hungUp) stop(s, "done", explain(error));
    });
  }, [stop]);

  /** Leaving the room is what hanging up means to the agent. */
  const hangUp = useCallback(() => {
    const s = session.current;
    if (!s?.open || s.hungUp) return;
    s.hungUp = true;
    s.leave();
    void ending.current();
  }, []);

  const unmuffle = useCallback(() => void session.current?.room?.startAudio(), []);

  return { status, problem, state, clock, levels, muffled, start, answer, hangUp, unmuffle };
}

function explain(error: unknown): TryProblem {
  if (error instanceof ApiProblem) {
    return error.kind === "busy" ? { kind: "busy", minutes: Math.max(1, Math.ceil(error.retryAfterS / 60)) } : { kind: "offline" };
  }
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") return { kind: "mic" };
    if (error.name === "NotFoundError" || error.name === "NotReadableError") return { kind: "nomic" };
  }
  return { kind: "offline" };
}
