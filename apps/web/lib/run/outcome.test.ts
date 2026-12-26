import { readFileSync } from "node:fs";
import { parseJsonl, ranked, reduceAll } from "@reachable/run";
import { expect, test } from "vitest";
import { translator } from "@/lib/i18n/index.ts";
import { isSynthetic } from "./flags.ts";
import { answerOf, outcome, outcomeTitle, overLimit, toGoTo, unpriced } from "./outcome.ts";

const load = (name: string) => reduceAll(parseJsonl(readFileSync(new URL(`../../../../fixtures/runs/${name}.jsonl`, import.meta.url), "utf8")));
const title = (name: string) => outcomeTitle(outcome(load(name)), translator("en"));

test("each test call is titled by what happened in it", () => {
  expect(title("live-found")).toBe("Has it, ₹1,350");
  expect(title("live-referral")).toBe("No, referred to Shinde Traders");
  expect(title("live-no-answer")).toBe("Nobody answered");
});

test("test calls are labelled synthetic and the demo runs are not", () => {
  for (const name of ["live-found", "live-referral", "live-no-answer"]) expect(isSynthetic(load(name).started)).toBe(true);
  for (const name of ["phaltan-net-found", "phaltan-widen", "phaltan-declined"]) expect(isSynthetic(load(name).started)).toBe(false);
});

test("a shop over the buyer's limit is not the one to go to, unless there is no other", () => {
  const events = parseJsonl(readFileSync(new URL("../../../../fixtures/runs/pune-budget.jsonl", import.meta.url), "utf8"));
  const state = reduceAll(events);
  const all = ranked(state).filter((l) => l.verdict);
  expect(all.filter((l) => overLimit(state, l)).map((l) => l.shop.name)).toEqual(["Ranvata Hardware"]);
  expect(toGoTo(state, all).map((l) => l.shop.name)).toEqual(["Dongarmatha Hardware"]);
  const only = { ...state, summary: { ...state.summary!, picks: state.summary!.picks.filter((p) => p.price_inr === 4200) } };
  expect(toGoTo(only, all).map((l) => l.shop.name)).toEqual(["Ranvata Hardware"]);
});

test("a shop that picked up and never said is not one we never reached, and a missing price is said", () => {
  const events = parseJsonl(readFileSync(new URL("../../../../fixtures/runs/pune-budget.jsonl", import.meta.url), "utf8"));
  const shy = reduceAll(events.map((e) => (e.type === "verdict.set" && e.lead_id === "lead-1" ? { ...e, has_item: "unknown" as const, p_yes: null } : e)));
  expect(["lead-1", "lead-4", "lead-5", "lead-2"].map((lead_id) => answerOf(shy, { lead_id }))).toEqual(["unsaid", "over", "yes", "unknown"]);
  expect([unpriced({ has_item: "yes" }), unpriced({ has_item: "yes", price_inr: 5 }), unpriced({ has_item: "no" }), unpriced(null)]).toEqual([true, false, false, false]);
});
