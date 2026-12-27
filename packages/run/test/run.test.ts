import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type RunEvent, activeCall, initialState, leads, openQuestion, parseJsonl, play, ranked, reduce, reduceAll, shopState,
  stage,
} from "../src";
import { brief, lead, log, proposal, verdict } from "./helpers";

const started = { type: "run.started", buyer_lang: "mr-IN", origin: { name: "P", lat: 0, lng: 0 } } as const;
const call = (lead_id: string) =>
  ({ type: "call.started", call_id: `c-${lead_id}`, lead_id, attempt: 1 }) as const;
const status = (lead_id: string, s: "dialing" | "connected") =>
  ({ type: "call.status", call_id: `c-${lead_id}`, status: s }) as const;
const ended = (lead_id: string, reached: boolean) =>
  ({ type: "call.ended", call_id: `c-${lead_id}`, duration_s: 9, reached }) as const;
const turn = (text: string, final: boolean) =>
  ({ type: "call.turn", call_id: "c-a", turn_id: "t1", speaker: "shop", text, lang: "mr-IN", final }) as const;

describe("reduce", () => {
  it("returns the same object for a seq it has applied", () => {
    const events = log(started, brief);
    const state = reduceAll(events);
    expect(reduce(state, events[0]!)).toBe(state);
  });

  it("does not mutate the previous state", () => {
    const [first, ...rest] = log(started, brief, lead("a"), call("a"), turn("का", true));
    const before = reduce(initialState(), first!);
    const copy = structuredClone(before);
    reduceAll(rest, before);
    expect(before).toEqual(copy);
  });

  it("replaces a partial with its final, and ignores a partial after the final", () => {
    const state = reduceAll(
      log(lead("a"), call("a"), turn("का", false), turn("काय? परत", true), turn("काय?", false)),
    );
    expect(state.calls[0]!.turns.map((t) => t.text)).toEqual(["काय? परत"]);
  });

  it("skips event types it does not know", () => {
    const [known, future] = log(started, brief);
    const state = reduceAll([known!, { ...future, type: "future.thing" } as unknown as RunEvent]);
    expect(state.brief).toBeNull();
    expect(state.events).toHaveLength(2);
  });
});

describe("selectors", () => {
  it("has one open question at a time, and none once there is a plan", () => {
    const ask = (question_id: string) =>
      ({ type: "brief.question" as const, question_id, about: "budget" as const, text: "?", options: [{ id: "a", label: "1" }, { id: "b", label: "2" }] }) satisfies Partial<RunEvent>;
    const events = log(
      started, ask("q-1"), { type: "brief.answer", question_id: "q-1", answer: "1", option_id: "a" },
      ask("q-2"), { type: "brief.answer", question_id: "q-2", answer: null }, brief,
    );
    const states = events.map((_, i) => reduceAll(events.slice(0, i + 1)));
    expect(states.map((s) => openQuestion(s)?.question_id)).toEqual([undefined, "q-1", undefined, "q-2", undefined, undefined]);
    expect(states.map(stage)).toEqual([...Array(5).fill("briefing"), "searching"]);
    expect(states.at(-1)!.questions.map((q) => q.reply?.answer)).toEqual(["1", null]);
  });

  it("walks through the stages", () => {
    const events = log(
      started, brief, lead("a"), call("a"), ended("a", true), proposal,
      { type: "proposal.answered", proposal_id: "p1", accepted: true },
      { type: "summary.ready", lang: "mr-IN", text: "", text_en: "", picks: [] },
      { type: "run.ended", reason: "found" },
    );
    const seen = events.map((_, i) => stage(reduceAll(events.slice(0, i + 1))));
    expect(seen).toEqual([
      "briefing", "searching", "searching", "calling", "searching", "paused", "searching", "summarising",
      "done",
    ]);
  });

  it("shows no active call while paused, even if one was left open", () => {
    const events = log(started, brief, lead("a"), call("a"), status("a", "connected"), proposal);
    expect(activeCall(reduceAll(events.slice(0, 5)))?.lead_id).toBe("a");
    const paused = reduceAll(events);
    expect(stage(paused)).toBe("paused");
    expect(activeCall(paused)).toBeNull();
    expect(shopState(paused, "a")).toBe("unknown");
  });

  it("ranks yes, then unknown, then no; then p_yes; then distance", () => {
    const state = reduceAll(
      log(
        lead("no", 0.1), lead("unknown", 0.1), lead("uncalled"), lead("yes-far", 9), lead("yes-near", 1),
        lead("yes-sure", 20),
        verdict("no", "no", 0.4), verdict("unknown", "unknown", null), verdict("yes-far", "yes", 0.6),
        verdict("yes-near", "yes", 0.6), verdict("yes-sure", "yes", 0.9),
      ),
    );
    expect(ranked(state).map((l) => l.lead_id)).toEqual([
      "yes-sure", "yes-near", "yes-far", "unknown", "uncalled", "no",
    ]);
  });

  it("never ranks unknown above yes, whatever the probabilities", () => {
    const state = reduceAll(
      log(lead("u", 0), lead("y", 99), verdict("u", "unknown", 0.99), verdict("y", "yes", 0.51)),
    );
    expect(ranked(state).map((l) => l.lead_id)).toEqual(["y", "u"]);
  });

  it("keeps the latest verdict", () => {
    const state = reduceAll(log(lead("a"), verdict("a", "unknown", null), verdict("a", "no", 0.1)));
    expect(leads(state)[0]!.verdict?.has_item).toBe("no");
  });

  it("never takes the agent's hint for a verdict", () => {
    const hint = { type: "verdict.hint", lead_id: "a", call_id: "c-a", has_item: "yes", price_inr: 4000 } as const;
    const hinted = reduceAll(log(lead("a"), call("a"), status("a", "connected"), hint));
    expect(leads(hinted)[0]!.verdict).toBeNull();
    expect(shopState(hinted, "a")).toBe("connected");
    expect(hinted.events.at(-1)?.type).toBe("verdict.hint");
    const judged = reduceAll(log(lead("a"), call("a"), status("a", "connected"), hint, verdict("a", "no", 0.1)));
    expect(leads(judged)[0]!.verdict?.has_item).toBe("no");
  });

  it("follows one shop across the map states", () => {
    const events = log(
      lead("a"), call("a"), status("a", "dialing"), status("a", "connected"), ended("a", true),
      verdict("a", "yes", 0.9),
    );
    const seen = events.map((_, i) => shopState(reduceAll(events.slice(0, i + 1)), "a"));
    expect(seen).toEqual(["unreached", "dialing", "dialing", "connected", "unknown", "yes"]);
  });
});

describe("replay", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const events = log(started, brief, lead("a"), lead("b")); // one second apart
  const seqs = (options: { speed?: number } = {}) => {
    const seen: number[] = [];
    const player = play(events, { ...options, onEvent: (e) => seen.push(e.seq) });
    return { seen, player };
  };

  it("re-times by `at`, and by speed", () => {
    const real = seqs();
    const fast = seqs({ speed: 2 });
    vi.advanceTimersByTime(1000);
    expect(real.seen).toEqual([1, 2]);
    expect(fast.seen).toEqual([1, 2, 3]);
  });

  it("pauses, resumes where it was, and changes speed midway", () => {
    const { seen, player } = seqs();
    vi.advanceTimersByTime(1500);
    player.pause();
    vi.advanceTimersByTime(60_000);
    expect(seen).toEqual([1, 2]);
    player.resume();
    vi.advanceTimersByTime(499);
    expect(seen).toEqual([1, 2]);
    vi.advanceTimersByTime(1);
    expect(seen).toEqual([1, 2, 3]);
    player.setSpeed(10);
    vi.advanceTimersByTime(100);
    expect(seen).toEqual([1, 2, 3, 4]);
  });

  it("stops from inside a handler, and calls onEnd only when it finishes", () => {
    const seen: number[] = [];
    const stoppedEnd = vi.fn();
    const player = play(events, {
      onEnd: stoppedEnd,
      onEvent: (e) => {
        seen.push(e.seq);
        if (e.seq === 2) player.stop();
      },
    });
    const finishedEnd = vi.fn();
    play(events, { onEvent: () => {}, onEnd: finishedEnd });
    vi.runAllTimers();
    expect(seen).toEqual([1, 2]);
    expect(stoppedEnd).not.toHaveBeenCalled();
    expect(finishedEnd).toHaveBeenCalledOnce();
  });

  it("rejects a speed it cannot play at", () => {
    for (const speed of [0, -1, NaN, Infinity]) {
      expect(() => play(events, { speed, onEvent: () => {} })).toThrow(RangeError);
    }
  });

  it("names the line that is not JSON", () => {
    expect(() => parseJsonl('{"seq":1}\n\n{oops')).toThrow("Line 3");
  });
});
