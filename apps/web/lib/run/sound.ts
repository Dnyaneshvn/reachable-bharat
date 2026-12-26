/** Plays the recorded voices, and remembers for this visit whether they were asked for. */
import { useEffect, useSyncExternalStore } from "react";
import { loudness } from "./levels.ts";

const KEY = "reachable.sound";
const STEP_MS = 20;
const FADE_S = 0.012;
/** After this long the words go on without it. */
const PATIENCE_MS = 5000;

let context: AudioContext | null = null;
let wanted: boolean | null = null;
const watchers = new Set<() => void>();
const tell = () => { for (const f of watchers) f(); };

/** Browsers only let a page make a sound from inside a click, so call this in one. */
export function openSound(): AudioContext {
  if (!context) {
    context = new AudioContext();
    context.addEventListener("statechange", tell);
  }
  if (context.state !== "running") void context.resume().catch(() => {});
  return context;
}

const asked = () => {
  if (wanted === null) {
    try { wanted = sessionStorage.getItem(KEY) === "on"; } catch { wanted = false; }
  }
  return wanted;
};

function setWanted(on: boolean) {
  wanted = on;
  try { sessionStorage.setItem(KEY, on ? "on" : "off"); } catch { /* Private windows may refuse; it still holds for this page. */ }
  if (on) openSound();
  tell();
}

const subscribe = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
/** On only if it can really be heard: a page that was reloaded stays silent until its first click. */
const isOn = () => asked() && context?.state === "running";
const never = () => () => {};

export function useSound(): { can: boolean; on: boolean; toggle(): void } {
  const can = useSyncExternalStore(never, () => "AudioContext" in window, () => false);
  const on = useSyncExternalStore(subscribe, isOn, () => false);
  useEffect(() => {
    if (!can || !asked() || isOn()) return;
    const wake = () => { if (asked()) openSound(); };
    addEventListener("click", wake, { once: true });
    return () => removeEventListener("click", wake);
  }, [can]);
  return { can, on, toggle: () => setWanted(!on) };
}

/** One call's sound, with how loud it is every 20 ms. */
export interface Take {
  buffer: AudioBuffer;
  /** 0 to 1, at `ms` from its start. */
  loud(ms: number): number;
}

const takes = new Map<string, Promise<Take>>();

/** Fetched once, when it is about to be played. `urls` are the same sound in different formats, the best one first. */
export function loadTake(urls: readonly string[]): Promise<Take> {
  const id = urls[0]!;
  const known = takes.get(id);
  if (known) return known;
  const made = (async () => {
    const buffer = await decoded(urls, AbortSignal.timeout(PATIENCE_MS));
    const loud = levelsOf(buffer.getChannelData(0), buffer.sampleRate);
    return { buffer, loud: (ms: number) => loud[Math.floor(ms / STEP_MS)] ?? 0 };
  })();
  takes.set(id, made);
  // The next try starts over.
  made.catch(() => takes.delete(id));
  return made;
}

async function decoded([url, ...others]: readonly string[], signal: AbortSignal): Promise<AudioBuffer> {
  const response = await fetch(url!, { signal });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const data = await response.arrayBuffer();
  try {
    return await openSound().decodeAudioData(data);
  } catch (error) {
    // Older Safari can't read Opus in WebM.
    if (others.length === 0) throw error;
    return decoded(others, signal);
  }
}

export function levelsOf(samples: Float32Array, rate: number): Float32Array {
  const step = Math.round((rate * STEP_MS) / 1000);
  const out = new Float32Array(Math.ceil(samples.length / step));
  for (let i = 0; i < out.length; i++) {
    const end = Math.min(samples.length, (i + 1) * step);
    let sum = 0;
    for (let k = i * step; k < end; k++) sum += samples[k]! ** 2;
    out[i] = loudness(Math.sqrt(sum / (end - i * step)));
  }
  return out;
}

/** One take, started and stopped without clicks. Also knows where it is, to be compared with the run's clock. */
export class Deck {
  #ctx = openSound();
  #playing: { node: AudioBufferSourceNode; gain: GainNode; zero: number } | null = null;

  constructor(private take: Take) {}

  /** Where the sound is, in ms from the start of the take. Null when it is stopped. */
  get at(): number | null {
    return this.#playing && (this.#ctx.currentTime - this.#playing.zero) * 1000;
  }

  /** Play from `ms`, `wait` ms from now. */
  play(ms: number, wait = 0) {
    this.stop();
    const when = this.#ctx.currentTime + wait / 1000;
    const node = this.#ctx.createBufferSource();
    const gain = this.#ctx.createGain();
    node.buffer = this.take.buffer;
    node.connect(gain).connect(this.#ctx.destination);
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(1, when + FADE_S);
    node.start(when, ms / 1000);
    this.#playing = { node, gain, zero: when - ms / 1000 };
  }

  stop() {
    if (!this.#playing) return;
    const { node, gain } = this.#playing;
    const now = this.#ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, FADE_S / 3);
    node.stop(now + FADE_S * 2);
    this.#playing = null;
  }
}
