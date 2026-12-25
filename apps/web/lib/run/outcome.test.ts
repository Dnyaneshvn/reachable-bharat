import { readFileSync } from "node:fs";
import { parseJsonl, reduceAll } from "@reachable/run";
import { expect, test } from "vitest";
import { translator } from "@/lib/i18n/index.ts";
import { isSynthetic } from "./flags.ts";
import { outcome, outcomeTitle } from "./outcome.ts";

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
