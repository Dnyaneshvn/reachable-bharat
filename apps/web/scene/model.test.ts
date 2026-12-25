import { readFileSync } from "node:fs";
import { parseJsonl, reduceAll } from "@reachable/run";
import { expect, test } from "vitest";
import { sceneModel } from "./model.ts";

const events = parseJsonl(readFileSync(new URL("../../../fixtures/runs/phaltan-net-found.jsonl", import.meta.url), "utf8"));

test("a shop nobody reached is never drawn as one that said no", () => {
  const { shops, active } = sceneModel(reduceAll(events), null);
  const state = Object.fromEntries(shops.map((s) => [s.name, s.state]));
  expect(state["Varad Bedding House"]).toBe("unknown");
  expect(state["Suyog Mattress"]).toBe("no");
  expect(state["Shinde Traders"]).toBe("yes");
  expect(state["Gharkul Home Needs"]).toBe("unreached");
  expect(active).toBeNull();
});

test("a referral is a thread between two shops, and each called shop has one from the buyer", () => {
  const { threads } = sceneModel(reduceAll(events), null);
  expect(threads.filter((t) => t.kind === "referral")).toMatchObject([{ from: "lead-2", to: "lead-6" }]);
  expect(threads.filter((t) => t.kind === "call")).toHaveLength(5);
  expect(threads.every((t) => t.kind === "referral" || t.from === null)).toBe(true);
});

test("only a roughly located shop, and its threads, are marked approximate", () => {
  const rough = events.map((e) => e.type === "lead.added" && e.lead_id === "lead-6"
    ? { ...e, shop: { ...e.shop, place: { ...e.shop.place, approx: true } } } : e);
  const { shops, threads } = sceneModel(reduceAll(rough), null);
  expect(shops.filter((s) => s.approx).map((s) => s.id)).toEqual(["lead-6"]);
  expect(threads.filter((t) => t.approx).every((t) => t.to === "lead-6")).toBe(true);
  expect(threads.some((t) => t.approx)).toBe(true);
});
