import { readFileSync } from "node:fs";
import { openProposal, parseJsonl, reduceAll } from "@reachable/run";
import { expect, test } from "vitest";
import { eventsAt, storySteps } from "./story.ts";

const load = (name: string) => parseJsonl(readFileSync(new URL(`../../../../fixtures/runs/${name}.jsonl`, import.meta.url), "utf8"));
const steps = storySteps(load("pune-budget"));
const end = (i: number) => reduceAll(steps[i]!.events.slice(0, steps[i]!.to));
const shop = (i: number, name: string) => end(i).leads.find((l) => l.shop.name === name)!;
const said = (i: number, lead: { lead_id: string }) => end(i).verdicts[lead.lead_id];

test("each step ends on what its text says", () => {
  // A drill, up to ₹3,000: three shops near Narhe, and the first call says it is an AI.
  expect([end(0).brief?.item_en, end(0).brief?.budget_inr, end(0).leads.length]).toEqual(["750 watt drill machine", 3000, 3]);
  expect(end(0).calls.map((c) => end(0).leads.find((l) => l.lead_id === c.lead_id)!.shop.name)).toEqual(["Bhakkam Hardware"]);
  expect(end(0).calls[0]!.status).toBe("connected");
  // Bhakkam names Ranvata Hardware, on no list, while still on the call.
  const named = end(1).leads.find((l) => l.referred_by)!;
  expect([named.shop.name, named.referred_by, end(1).calls.length, end(1).calls[0]!.status]).toEqual(["Ranvata Hardware", shop(1, "Bhakkam Hardware").lead_id, 1, "connected"]);
  // Bhakkam has none; Ranvata has it for ₹4,200, over the limit, and the search asks about Katraj.
  expect(said(2, shop(2, "Bhakkam Hardware"))?.has_item).toBe("no");
  expect([said(2, shop(2, "Ranvata Hardware"))?.has_item, said(2, shop(2, "Ranvata Hardware"))?.price_inr]).toEqual(["yes", 4200]);
  expect(openProposal(end(2))?.to_area?.name).toBe("Katraj");
  // Found in Katraj for ₹2,650.
  expect([said(3, shop(3, "Dongarmatha Hardware"))?.has_item, said(3, shop(3, "Dongarmatha Hardware"))?.price_inr]).toEqual(["yes", 2650]);
  expect(end(3).summary).not.toBeNull();
});

test("only the shops this search called are called", () => {
  const called = new Set(end(3).calls.map((c) => end(3).leads.find((l) => l.lead_id === c.lead_id)!.shop.name));
  expect([...called]).toEqual(["Bhakkam Hardware", "Ranvata Hardware", "Dongarmatha Hardware"]);
});

test("scrolling stays inside a step", () => {
  for (const s of steps) {
    expect([eventsAt(s, -1), eventsAt(s, 0), eventsAt(s, 1), eventsAt(s, 9)]).toEqual([s.from, s.from, s.to, s.to]);
    expect(s.from).toBeLessThan(s.to);
  }
});
