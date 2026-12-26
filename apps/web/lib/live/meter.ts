import { loudness, type LevelTape } from "@/lib/run/levels.ts";

const EVERY_MS = 40;

/** Measures both sides of a live call and writes the levels to a tape for the waveforms. */
export class Meter {
  #ctx: AudioContext;
  #taps = new Map<"agent" | "shop", { node: MediaStreamAudioSourceNode; analyser: AnalyserNode; data: Float32Array<ArrayBuffer> }>();
  #timer: ReturnType<typeof setInterval>;

  /** Make this inside the click: Safari keeps an audio context silent otherwise. */
  constructor(tape: LevelTape, now: () => number) {
    this.#ctx = new AudioContext();
    void this.#ctx.resume();
    this.#timer = setInterval(() => tape.add(now(), this.#level("agent"), this.#level("shop")), EVERY_MS);
  }

  listen(who: "agent" | "shop", track: MediaStreamTrack) {
    this.#taps.get(who)?.node.disconnect();
    const node = this.#ctx.createMediaStreamSource(new MediaStream([track]));
    const analyser = this.#ctx.createAnalyser();
    analyser.fftSize = 1024;
    // Not connected to the speakers: this only measures.
    node.connect(analyser);
    this.#taps.set(who, { node, analyser, data: new Float32Array(analyser.fftSize) });
  }

  #level(who: "agent" | "shop") {
    const tap = this.#taps.get(who);
    if (!tap) return 0;
    tap.analyser.getFloatTimeDomainData(tap.data);
    let sum = 0;
    for (const v of tap.data) sum += v * v;
    return loudness(Math.sqrt(sum / tap.data.length));
  }

  close() {
    clearInterval(this.#timer);
    void this.#ctx.close();
  }
}
