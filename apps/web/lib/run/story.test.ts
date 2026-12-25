import { readFileSync } from "node:fs";
import { openProposal, parseJsonl, reduceAll } from "@reachable/run";
import { expect, test } from "vitest";
import { eventsAt, storySteps } from "./story.ts";

const load = (name: string) => parseJsonl(readFileSync(new URL(`../../../../fixtures/runs/${name}.jsonl`, import.meta.url), "utf8"));
const steps = storySteps(load("phaltan-net-found"), load("phaltan-widen"));
const end = (i: number) => reduceAll(steps[i]!.events.slice(0, steps[i]!.to));

test("each step ends on what its text says", () => {
  expect(end(0).leads.some((l) => l.referred_by)).toBe(false);
  expect(end(0).calls.length).toBeGreaterThan(1);
  const called = end(1).leads.find((l) => l.referred_by)!;
  expect(end(1).verdicts[called.lead_id]?.has_item).toBe("yes");
  expect(openProposal(end(2))?.to_area?.name).toBe("Baramati");
  expect(end(3).summary).not.toBeNull();
});

test("scrolling stays inside a step", () => {
  for (const s of steps) {
    expect([eventsAt(s, -1), eventsAt(s, 0), eventsAt(s, 1), eventsAt(s, 9)]).toEqual([s.from, s.from, s.to, s.to]);
    expect(s.from).toBeLessThan(s.to);
  }
});
