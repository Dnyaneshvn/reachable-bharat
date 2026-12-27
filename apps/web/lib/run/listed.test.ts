import { readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { LISTED, listed } from "./listed.ts";

const files = readdirSync(new URL("../../../../fixtures/runs", import.meta.url)).filter((f) => f.endsWith(".jsonl")).map((f) => f.slice(0, -6));

test("every listed search has a recording", () => {
  for (const id of LISTED) expect(files).toContain(id);
});

test("lists in the chosen order and leaves the rest out", () => {
  const all = ["live-found", "demo-gu-found", "pune-farther", "phaltan-widen", "pune-budget", "pune-budget-v1"].map((id) => ({ id }));
  expect(listed(all).map((r) => r.id)).toEqual(["pune-budget", "phaltan-widen", "demo-gu-found"]);
});
