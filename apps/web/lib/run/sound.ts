/** Plays the recorded voices. They are on unless the visitor muted them, and that is remembered in this browser. */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { loudness } from "./levels.ts";

const KEY = "reachable.sound";
const STEP_MS = 20;
const FADE_S = 0.012;
/** After this long the words go on without it. */
const PATIENCE_MS = 5000;
/** A browser that lets a press start the sound does it well within this. */
const STUCK_MS = 700;
/** Which of these a browser takes as a press differs: with a finger it is letting go, with a mouse pressing down. */
const PRESSES = ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const;

let context: AudioContext | null = null;
let wanted: boolean | null = null;
/** Something was pressed and there is still no sound. */
let stuck = false;
let checking: ReturnType<typeof setTimeout> | undefined;
const watchers = new Set<() => void>();
const tell = () => { for (const f of watchers) f(); };

/** Made before any press too: only its state says whether this browser lets the page be heard. */
function theContext(): AudioContext {
  if (!context) {
    context = new AudioContext();
    context.addEventListener("statechange", () => {
      if (context?.state === "running") stuck = false;
      tell();
    });
  }
  return context;
}

/** Browsers only let a page make a sound from inside a press, so call this in one. */
export function openSound(): AudioContext {
  const ctx = theContext();
  // iOS has a state of its own, "interrupted", after a phone call or a locked screen.
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
  return ctx;
}

/** Opens it in a press, and finds out whether that was enough. */
function press() {
  openSound();
  clearTimeout(checking);
  checking = setTimeout(() => {
    const still = context?.state !== "running";
    if (still === stuck) return;
    stuck = still;
    tell();
  }, STUCK_MS);
}

/**
 * On an iPhone, sound made this way follows the silent switch, and a page can't see that switch: the call would go by
 * unheard while the page says it is on. As "playback" it is heard, like a video. The microphone needs it back on "auto".
 */
export function iphoneSession(type: "playback" | "auto") {
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
  if (!audioSession || audioSession.type === type) return;
  try { audioSession.type = type; } catch { /* Then the switch decides. */ }
}

const isWanted = () => {
  if (wanted === null) {
    try { wanted = localStorage.getItem(KEY) !== "off"; } catch { wanted = true; }
  }
  return wanted;
};

function setWanted(on: boolean) {
  wanted = on;
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* Private windows may refuse; it still holds for this page. */ }
  tell();
}

const subscribe = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
const runs = () => context?.state === "running";
const never = () => () => {};

export interface Sound {
  can: boolean;
  /** Not muted by the visitor. */
  wanted: boolean;
  /** Wanted, and the browser lets it be heard. */
  on: boolean;
  /** It lets a page be heard, whatever the visitor chose here. */
  open: boolean;
  /** Something was pressed, and the browser still doesn't. */
  stuck: boolean;
  listen(): void;
  mute(): void;
}

/** With `voiced`, the first press anywhere on the page starts the sound. */
export function useSound(voiced = false): Sound {
  const can = useSyncExternalStore(never, () => "AudioContext" in window, () => false);
  const wants = useSyncExternalStore(subscribe, isWanted, () => true);
  const open = useSyncExternalStore(subscribe, runs, () => false);
  const isStuck = useSyncExternalStore(subscribe, () => stuck, () => false);
  useEffect(() => {
    if (!can || !voiced || !wants) return;
    // Where the visitor has allowed it for this site, this is enough.
    openSound();
    const pressed = (e: Event) => {
      if (runs() || (e.target instanceof Element && e.target.closest("[data-sound]"))) return;
      press();
    };
    const back = () => { if (document.visibilityState === "visible" && !runs()) openSound(); };
    for (const kind of PRESSES) addEventListener(kind, pressed, { capture: true, passive: true });
    document.addEventListener("visibilitychange", back);
    return () => {
      for (const kind of PRESSES) removeEventListener(kind, pressed, { capture: true });
      document.removeEventListener("visibilitychange", back);
    };
  }, [can, voiced, wants]);
  return useMemo(() => ({
    can, wanted: wants, on: wants && open, open, stuck: isStuck,
    listen() { setWanted(true); press(); },
    mute() { setWanted(false); },
  }), [can, wants, open, isStuck]);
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
    return await theContext().decodeAudioData(data);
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
    iphoneSession("playback");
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
