import { readFileSync } from "node:fs";
import { parseJsonl, reduceAll } from "@reachable/run";
import { expect, test } from "vitest";
import { amount } from "./limits.ts";
import { named, rows, stageOf } from "./rows.ts";
import { MOST, put, type Kept } from "./searches.ts";

const load = (name: string) => parseJsonl(readFileSync(new URL(`../../../../fixtures/runs/${name}.jsonl`, import.meta.url), "utf8"));
const net = load("phaltan-net-found");
const widen = load("phaltan-widen");
const upTo = (events: typeof net, seq: number) => reduceAll(events.filter((e) => e.seq <= seq));

test("a price is read the way it is typed", () => {
  expect(["₹1,500", "1500/-", "१,५००", " 2 000 "].map(amount)).toEqual([1500, 1500, 1500, 2000]);
  expect(["", "any", "0"].map(amount)).toEqual([null, null, null]);
});

test("a search goes from plan to result, and a question comes before everything else", () => {
  expect([1, 7, 8, 87].map((seq) => stageOf(upTo(net, seq)))).toEqual(["reading", "plan", "live", "result"]);
  expect([45, 46, 47].map((seq) => stageOf(upTo(widen, seq)))).toEqual(["live", "gate", "live"]);
});

test("shops stand in the order they were called, then the ones to come", () => {
  const at = (seq: number) => rows(upTo(net, seq)).map((r) => `${r.lead.lead_id} ${r.when}`);
  expect(at(7)).toEqual([1, 2, 3, 4, 5].map((n) => `lead-${n} next`));
  // The call is over and judged, and stays open until the next one starts.
  expect(at(33).slice(0, 3)).toEqual(["lead-1 past", "lead-2 now", "lead-3 next"]);
  // The shop that was suggested is called before one that was on the list from the start.
  expect(at(75).slice(4)).toEqual(["lead-6 now", "lead-5 next"]);
});

test("while the search asks, and until it moves on, no line is open", () => {
  for (const seq of [46, 47]) expect(rows(upTo(widen, seq)).some((r) => r.when === "now")).toBe(false);
});

test("a shop that was only named is on the page before it is on the list", () => {
  expect(named(upTo(widen, 46)).map((n) => n.name)).toEqual(["Nirdhar Surgical", "Anvay Surgical"]);
  expect(named(upTo(widen, 60))).toEqual([]);
});

test("a search is kept once, the newest first, and the oldest go", () => {
  const one = (id: number) => ({ id: String(id) }) as Kept;
  let all: Kept[] = [];
  for (let i = 0; i < MOST + 3; i++) all = put(all, one(i));
  all = put(all, one(8));
  expect(all).toHaveLength(MOST);
  expect(all.slice(0, 2).map((k) => k.id)).toEqual(["8", String(MOST + 2)]);
});

test("a shop that is being called is not also listed as never called, however its name was heard", () => {
  expect(named(reduceAll(load("pune-referral")))).toEqual([]);
  // The other shop somebody named really wasn't called.
  expect(named(reduceAll(load("pune-farther"))).map((n) => n.name)).toEqual(["Vijaytara Electric"]);
});

test("a name written in another script, or without a place, is read for what it is", () => {
  const run = load("pune-farther").map((e) => (e.type !== "referral.captured" ? e
    : e.from_lead_id === "lead-1" ? { ...e, name: "डोंगरमाथा hardware सातारा रोड" } : { ...e, place_hint: "not specified" }));
  expect(named(reduceAll(run))).toEqual([{ name: "Vijaytara Electric", hint: undefined, from: "lead-2" }]);
});
