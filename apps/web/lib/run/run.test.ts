import { readFileSync } from "node:fs";
import { openProposal, parseJsonl, reduceAll, stage } from "@reachable/run";
import { expect, test } from "vitest";
import { callMoment, gateMoment, landingMoment } from "./moments.ts";
import { LevelTape } from "./levels.ts";
import { phase } from "./phase.ts";
import { levelAt, speeches } from "./speech.ts";

const load = (name: string) =>
  parseJsonl(readFileSync(new URL(`../../../../fixtures/runs/${name}.jsonl`, import.meta.url), "utf8"));
const found = load("phaltan-net-found");
const widen = load("phaltan-widen");

test("turns never overlap, and sit inside the call", () => {
  for (const events of [found, widen]) {
    const state = reduceAll(events);
    for (const call of state.calls.filter((c) => c.ended?.reached)) {
      const spoken = speeches(state.events, call);
      expect(spoken.length).toBe(call.turns.length);
      spoken.forEach((s, i) => {
        expect(s.to, `${call.call_id} ${s.turn_id}`).toBeGreaterThan(s.from);
        expect(s.to).toBeLessThanOrEqual(Date.parse(call.ended!.at));
        const next = spoken[i + 1];
        if (next) expect(next.from).toBeGreaterThanOrEqual(s.to);
      });
    }
  }
});

test("levels are silent outside the turn and within 0 to 1 inside it", () => {
  const state = reduceAll(found);
  const [first] = speeches(state.events, state.calls[1]!);
  expect(levelAt(first!, first!.from - 1)).toBe(0);
  expect(levelAt(first!, first!.to)).toBe(0);
  const inside = Array.from({ length: 200 }, (_, i) => levelAt(first!, first!.from + ((first!.to - first!.from) * i) / 200));
  expect(Math.max(...inside)).toBeGreaterThan(0.6);
  expect(Math.max(...inside)).toBeLessThanOrEqual(1);
});

test("each frame holds on the moment it is about", () => {
  const landing = reduceAll(found.slice(0, landingMoment(found).best + 1));
  expect(stage(landing)).toBe("calling");
  expect(landing.referrals.length).toBeGreaterThan(0);

  const call = reduceAll(found.slice(0, callMoment(found).best + 1));
  expect(Object.values(call.calls.at(-1)!.tones).map((t) => t.style)).toContain("repair");

  const gate = reduceAll(widen.slice(0, gateMoment(widen).best + 1));
  expect(stage(gate)).toBe("paused");
  expect(openProposal(gate)?.kind).toBe("widen_area");
});

test("each stretch of a run has one thing to show", () => {
  const phases = (events: typeof found) => {
    const seen = events.map((_, i) => phase(reduceAll(events.slice(0, i + 1))));
    return seen.filter((p, i) => p !== seen[i - 1]);
  };
  expect(phases(found)).toEqual(["brief", "call", "ledger"]);
  expect(phases(widen)).toEqual(["brief", "call", "gate", "leaving", "call", "ledger"]);
  expect(phases(load("phaltan-declined")).slice(-2)).toEqual(["call", "ledger"]);
});

test("a level tape answers only for times it measured", () => {
  const tape = new LevelTape();
  tape.add(1000, 0.5, 0);
  tape.add(1050, 0, 0.8);
  tape.add(1040, 1, 1); // the clock stepped back
  expect(tape.at(1010, "agent")).toBe(0.5);
  expect(tape.at(1060, "shop")).toBe(0.8);
  expect(tape.at(900, "agent")).toBe(0);
  expect(tape.at(5000, "shop")).toBe(0);
});
