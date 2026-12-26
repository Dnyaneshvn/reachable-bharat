"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loudness } from "@/lib/run/levels.ts";
import { ApiProblem, dictate } from "./api.ts";
import { askForMic, micProblem } from "./room.ts";

/** The most the API takes. A longer recording is refused, and still counts as one of the day's ten. */
export const LISTEN_MS = 15_000;
/** Shorter than this was a slip of the finger, and isn't sent. */
const SLIP_MS = 400;

export type DictationProblem = "mic" | "nomic" | "none" | "long" | "limit" | "offline";
/** `heard`: the words are in the field, to be checked. */
type Phase = "idle" | "opening" | "listening" | "reading" | "heard";

/** One recording: in memory, sent once, and dropped. */
class Take {
  open = true;
  track: MediaStreamTrack | null = null;
  recorder: MediaRecorder | null = null;
  since = 0;
  timer: ReturnType<typeof setTimeout> | undefined;
  frame = 0;
  readonly ctx = new AudioContext();
  readonly asked = new AbortController();

  hush() {
    clearTimeout(this.timer);
    cancelAnimationFrame(this.frame);
    this.track?.stop();
    if (this.ctx.state !== "closed") void this.ctx.close();
  }
  drop() {
    this.open = false;
    this.asked.abort();
    this.hush();
  }
}

/** Safari records mp4, the others webm. */
const kind = () => ["audio/webm", "audio/mp4", "audio/ogg"].find((type) => MediaRecorder.isTypeSupported(type));

/** Says the request instead of typing it. `onLevel` gets how loud it is, 0 to 1, for every frame. */
export function useDictation(onText: (text: string) => void, onLevel: (level: number) => void) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [problem, setProblem] = useState<DictationProblem | null>(null);
  const take = useRef<Take | null>(null);
  const tell = useRef({ onText, onLevel });
  useEffect(() => { tell.current = { onText, onLevel }; });
  useEffect(() => () => take.current?.drop(), []);

  const end = useCallback((one: Take, why: DictationProblem | null, next: Phase = "idle") => {
    if (!one.open) return;
    one.drop();
    tell.current.onLevel(0);
    setPhase(next);
    setProblem(why);
  }, []);

  const start = useCallback(async () => {
    take.current?.drop();
    setProblem(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setProblem("nomic");
    // Made inside the press, or Safari keeps it silent.
    const one = new Take();
    take.current = one;
    void one.ctx.resume();
    setPhase("opening");
    try {
      const track = await askForMic();
      one.track = track;
      if (!one.open) return track?.stop();
      if (!track) return end(one, "nomic");
      const stream = new MediaStream([track]);
      const type = kind();
      const recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 48_000 });
      one.recorder = recorder;
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => { parts.push(e.data); };
      recorder.onstop = async () => {
        const long = performance.now() - one.since;
        one.hush();
        tell.current.onLevel(0);
        if (!one.open) return;
        if (long < SLIP_MS) return end(one, "none");
        setPhase("reading");
        try {
          const { text } = await dictate(new Blob(parts, { type: recorder.mimeType.split(";")[0]! }), one.asked.signal);
          if (!one.open) return;
          tell.current.onText(text);
          end(one, null, "heard");
        } catch (error) {
          const { kind, code } = error instanceof ApiProblem ? error : { kind: "offline", code: "" };
          end(one, code === "not_heard" ? "none" : code === "too_long" || code === "too_big" ? "long" : kind === "busy" || kind === "cap" ? "limit" : "offline");
        }
      };
      recorder.start();
      one.since = performance.now();
      setPhase("listening");
      one.timer = setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, LISTEN_MS);

      const analyser = one.ctx.createAnalyser();
      analyser.fftSize = 1024;
      one.ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Float32Array(analyser.fftSize);
      const look = () => {
        analyser.getFloatTimeDomainData(data);
        tell.current.onLevel(loudness(Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length)));
        one.frame = requestAnimationFrame(look);
      };
      look();
    } catch (error) {
      end(one, micProblem(error) ?? "nomic");
    }
  }, [end]);

  const stop = useCallback(() => {
    const one = take.current;
    if (one?.recorder?.state === "recording") one.recorder.stop();
    else if (one) end(one, null);
  }, [end]);
  /** Never mind: nothing is sent. */
  const cancel = useCallback(() => {
    if (take.current) end(take.current, null);
    setPhase("idle");
    setProblem(null);
  }, [end]);

  return { phase, problem, start, stop, cancel };
}
export type Dictation = ReturnType<typeof useDictation>;
