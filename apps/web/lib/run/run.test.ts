import { readFileSync } from "node:fs";
import { openProposal, parseJsonl, reduceAll, stage } from "@reachable/run";
import { expect, test } from "vitest";
import { callMoment, gateMoment, landingMoment } from "./moments.ts";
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
