import { existsSync, readFileSync, readdirSync } from "node:fs";
import { reduceAll, parseJsonl, type RunEvent } from "@reachable/run";
import { expect, test, vi } from "vitest";
import { RunClock } from "./clock.ts";
import { levelsOf } from "./sound.ts";
import { speeches } from "./speech.ts";
import { steady, voicePace, voicesAt, withVoices, type Cues } from "./voices.ts";

const at = (path: string) => new URL(`../../${path}`, import.meta.url);
const ids = readdirSync(at("public/voices")).filter((id) => existsSync(at(`public/voices/${id}/cues.json`)));
const load = (id: string) => ({
  events: parseJsonl(readFileSync(at(`../../fixtures/runs/${id}.jsonl`), "utf8")),
  cues: JSON.parse(readFileSync(at(`public/voices/${id}/cues.json`), "utf8")) as Cues,
});
const ms = (e: RunEvent | undefined) => Date.parse(e!.at);

test.each(ids)("%s: the words keep to the voices, and nothing is lost", (id) => {
  const { events, cues } = load(id);
  const run = withVoices(events, cues, voicesAt(id));
  expect(run.events.map((e) => e.seq)).toEqual(events.map((e) => e.seq));
  run.events.forEach((e, i) => {
    if (i > 0) expect(ms(e)).toBeGreaterThanOrEqual(ms(run.events[i - 1]));
    // Only a shopkeeper's first partial comes earlier than it was: when they start to speak.
    if (e.type !== "call.turn" || e.speaker === "agent" || e.final) expect(ms(e)).toBeGreaterThanOrEqual(ms(events[i]));
  });
  const state = reduceAll([...run.events]);
  for (const call of state.calls) {
    const voice = run.voices!.calls.get(call.call_id);
    // A call nobody answered has no sound; everyone who spoke is in the cues.
    expect(Boolean(voice), call.call_id).toBe(call.turns.length > 0);
    if (!voice) continue;
    expect(voice.urls.length).toBeGreaterThan(0);
    for (const url of voice.urls) expect(existsSync(at(`public${url}`)), url).toBe(true);
    expect(Date.parse(call.ended!.at)).toBeGreaterThanOrEqual(voice.turns.at(-1)!.to);
    const spoken = speeches(run.events, call, run.voices);
    call.turns.forEach((turn, i) => {
      const span = run.voices!.turns.get(turn.turn_id)!;
      expect(spoken[i]).toMatchObject({ from: span.from, to: span.to });
      // A shopkeeper's words aren't shown before they have been said.
      if (turn.speaker === "shop") expect(Date.parse(turn.at)).toBeGreaterThanOrEqual(span.to);
    });
  }
});

test("without cues a run stays as it was", () => {
  const { events } = load("demo-found");
  expect(withVoices(events, null, "")).toEqual({ events, voices: null });
});

test("a voice slower than the call holds up everything after it", () => {
  const { events, cues } = load("demo-referral");
  const slow = structuredClone(cues);
  const turns = slow.calls["call-1"]!.turns;
  for (const turn of turns) { turn.start_ms *= 2; turn.end_ms *= 2; }
  const plain = withVoices(events, cues, "").events;
  const late = withVoices(events, slow, "").events;
  const gaps = late.map((e, i) => ms(e) - ms(plain[i]));
  const ended = late.findIndex((e) => e.type === "call.ended");
  expect(gaps[ended]).toBeGreaterThan(10_000);
  // The second call is as long as before, only later.
  expect(new Set(gaps.slice(ended)).size).toBe(1);
});

test("above 1× the voices stay at 1× and the pauses go by", () => {
  const { events, cues } = load("demo-referral");
  const { voices } = withVoices(events, cues, "");
  const pace = voicePace(voices!, 2);
  const [one, two] = [...voices!.calls.values()];
  const [first, second] = one!.turns;
  expect(pace(one!.from - 1000)).toEqual({ rate: 2, until: one!.from });
  expect(pace(first!.from + 10)).toEqual({ rate: 1, until: first!.to });
  expect(pace(first!.to)).toEqual({ rate: 12, until: second!.from });
  expect(pace(one!.turns.at(-1)!.to)).toEqual({ rate: 2, until: two!.from });
  expect(pace(two!.to + 1)).toEqual({ rate: 2, until: Infinity });
  expect(voicePace(voices!, 1)(first!.to).rate).toBe(1);
});

test("the clock follows its pace exactly, and stops at the next event", () => {
  vi.useFakeTimers({ toFake: ["performance"] });
  try {
    const clock = new RunClock();
    clock.mark(0, 1500);
    clock.set({ running: true, pace: (t) => (t < 1000 ? { rate: 1, until: 1000 } : t < 3000 ? { rate: 10, until: 3000 } : { rate: 2, until: Infinity }) });
    expect(clock.until(3000)).toBe(1200);
    expect(clock.until(4000)).toBe(1700);
    vi.advanceTimersByTime(1100);
    expect(clock.free()).toBe(2000);
    expect(clock.now()).toBe(1500);
    clock.expect(4000);
    expect(clock.now()).toBe(2000);
    vi.advanceTimersByTime(200);
    expect(clock.now()).toBe(3200);
    clock.set({ pace: steady(1) });
    vi.advanceTimersByTime(100);
    expect(clock.now()).toBe(3300);
    clock.set({ running: false });
    vi.advanceTimersByTime(100);
    expect(clock.now()).toBe(3300);
  } finally {
    vi.useRealTimers();
  }
});

test("levels are what the file measures", () => {
  const rate = 16_000;
  const samples = Float32Array.from({ length: rate }, (_, i) => (i < rate / 2 ? 0 : 0.2 * Math.sin((2 * Math.PI * 220 * i) / rate)));
  const levels = levelsOf(samples, rate);
  expect(levels.length).toBe(50);
  expect(levels[10]).toBe(0);
  // 0.2 peak is -17 dBFS RMS.
  expect(levels[40]).toBeCloseTo(0.825, 1);
});

test("a visitor who took the call is read, not heard, at the time they spoke", () => {
  const { events, cues } = load("demo-found");
  const taken = structuredClone(cues);
  for (const turn of taken.calls["call-1"]!.turns) if (turn.speaker === "shop") { turn.voiced = false; turn.end_ms = turn.start_ms; }
  const run = withVoices(events, taken, "");
  const when = (list: readonly RunEvent[]) => list.filter((e) => e.type === "call.turn" && e.speaker === "shop").map(ms);
  expect(when(run.events)).toEqual(when(events));
  const state = reduceAll([...run.events]);
  const spoken = speeches(run.events, state.calls[0]!, run.voices).filter((s) => s.speaker === "shop");
  for (const s of spoken) expect(s.to - s.from).toBeGreaterThan(500);
  const [gap] = run.voices!.calls.get("call-1")!.turns.filter((s) => !s.voiced);
  expect(voicePace(run.voices!, 2)(gap!.from).rate).toBe(2);
});
