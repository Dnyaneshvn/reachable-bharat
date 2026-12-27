import { readFileSync } from "node:fs";
import { Ajv } from "ajv";
import addFormats from "ajv-formats";
import { describe, expect, it } from "vitest";
import { type RunEvent, coverage, initialState, ranked, reduce, reduceAll, stage } from "../src";
import { fixture, fixtures } from "./helpers";

const schema = JSON.parse(
  readFileSync(new URL("../schema/run-event.schema.json", import.meta.url), "utf8"),
);
const ajv = new Ajv({ allErrors: true });
addFormats.default(ajv);
const validate = ajv.compile(schema);

const seconds = (events: RunEvent[]) =>
  (Date.parse(events.at(-1)!.at) - Date.parse(events[0]!.at)) / 1000;

// The `phaltan-` runs are written by hand (scripts/make_fixtures.py). The others are real, saved as they happened,
// so they are held to the contract and the product rules but not to the script: `live-` is one call, `demo-` and `pune-` a
// whole search among the simulated shops of the demo towns.
const written = fixtures.filter(([name]) => name.startsWith("phaltan-"));
const searches = fixtures.filter(([name]) => /^(demo|pune)-/.test(name));

it("has the runs the web app shows", () => {
  expect(written.map(([name]) => name)).toEqual(["phaltan-declined", "phaltan-net-found", "phaltan-widen"]);
  expect(searches.map(([name]) => name)).toEqual([
    "demo-bn-found", "demo-found", "demo-gu-found", "demo-kn-found", "demo-questions", "demo-referral", "demo-ta-found",
    "demo-te-found", "demo-widen", "pune-budget-v1", "pune-budget", "pune-farther", "pune-near", "pune-referral",
  ]);
});

describe.each(fixtures)("%s", (name, events) => {
  it("matches the schema on every line", () => {
    for (const event of events) {
      expect(validate(event), `seq ${event.seq}: ${ajv.errorsText(validate.errors)}`).toBe(true);
    }
  });

  it("is one ordered run", () => {
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    expect(new Set(events.map((e) => e.run))).toEqual(new Set([name]));
    expect(events.map((e) => e.at)).toEqual(events.map((e) => e.at).toSorted());
    expect(events[0]!.type).toBe("run.started");
    expect(events.at(-1)!.type).toBe("run.ended");
  });

  it("holds no unmasked phone number, in any script", () => {
    // Spoken text counts too: seven or more digits in a row, however they are spaced.
    const text = JSON.stringify(events.map(({ at, ...rest }) => rest));
    expect(text).not.toMatch(/[0-9०-९](?:[ -]?[0-9०-९]){6,}/);
  });

  it("says it is an AI in the first sentence of every answered call", () => {
    for (const call of reduceAll(events).calls.filter((c) => c.ended?.reached)) {
      expect(call.turns[0]?.speaker).toBe("agent");
      expect(call.turns[0]?.text.split(". ")[0]).toContain("AI");
    }
  });

  it("never turns an unreached shop into a no", () => {
    for (const call of reduceAll(events).calls.filter((c) => !c.ended?.reached)) {
      const verdict = events.find((e) => e.type === "verdict.set" && e.call_id === call.call_id);
      expect(verdict).toMatchObject({ has_item: "unknown", p_yes: null });
    }
  });

  it("folds to the same state twice, and when every event is delivered twice", () => {
    const once = reduceAll(events);
    expect(reduceAll(events)).toEqual(once);
    expect(reduceAll(events.flatMap((e) => [e, e]))).toEqual(once);
    expect(reduceAll(events, once)).toBe(once);
    expect(stage(once)).toBe("done");
  });

  it("folds to the same state when the backfill arrives after live events", () => {
    const cut = Math.floor(events.length / 2);
    expect(reduceAll([...events.slice(cut), ...events])).toEqual(reduceAll(events));
  });
});

describe.each(searches)("%s, a real search", (_, events) => {
  const at = (type: string) => events.findIndex((e) => e.type === type);

  it("says that the shops are simulated", () => {
    expect(events[0]).toMatchObject({ type: "run.started", synthetic_shopkeeper: true });
  });

  it("rings one shop at a time, each once, and at most eight", () => {
    const line = events.filter((e) => e.type === "call.started" || e.type === "call.ended").map((e) => e.type);
    expect(line).toEqual(line.map((_, i) => (i % 2 ? "call.ended" : "call.started")));
    const rung = events.flatMap((e) => (e.type === "call.started" ? [e.lead_id] : []));
    expect(new Set(rung).size).toBe(rung.length);
    expect(rung.length).toBeLessThanOrEqual(8);
  });

  it("goes further away only once the buyer has agreed", () => {
    const brief = events.find((e) => e.type === "brief.set")!;
    const far = events.findIndex((e) => e.type === "lead.added" && e.road_km! > brief.area.radius_km);
    if (far < 0) return;
    expect(events[at("proposal.raised") + 1]).toMatchObject({ type: "proposal.answered", accepted: true });
    expect(far).toBeGreaterThan(at("proposal.answered"));
  });

  it("ends with a shop that has it within the budget", () => {
    expect(events.at(-2)?.type).toBe("summary.ready");
    const { summary, brief } = reduceAll(events);
    expect(events.at(-1)).toMatchObject({ reason: "found" });
    expect(summary!.picks[0]!.price_inr).toBeLessThanOrEqual(brief!.budget_inr ?? Infinity);
  });
});

describe.each(written)("%s, as written", (_, events) => {
  it("lasts 2 to 4 minutes", () => {
    expect(seconds(events)).toBeGreaterThanOrEqual(120);
    expect(seconds(events)).toBeLessThanOrEqual(240);
  });

  it("glosses every shop turn in English", () => {
    for (const call of reduceAll(events).calls) {
      for (const turn of call.turns) expect(turn.final && turn.gloss_en).toBeTruthy();
    }
  });

  it("names every shop in its own script too", () => {
    for (const { shop } of reduceAll(events).leads) expect(shop.name_local).toMatch(/[\u0900-\u097F]/);
  });

  it("gives the brief and every proposal an English line", () => {
    for (const event of events) {
      if (event.type === "brief.set") expect(event.item_en).toBeTruthy();
      if (event.type === "proposal.raised") expect(event.message_en).toBeTruthy();
    }
  });

  it("does nothing between a proposal and its answer", () => {
    events.forEach((event, i) => {
      if (event.type === "proposal.raised") expect(events[i + 1]?.type).toBe("proposal.answered");
    });
  });
});

it("tells the demo story", () => {
  const state = reduceAll(fixture("phaltan-net-found"));
  expect(ranked(state)[0]).toMatchObject({
    shop: { name: "Shinde Traders" }, source: "referral", verdict: { has_item: "yes", price_inr: 1350 },
  });
  expect(coverage(state)).toEqual({ reached: 4, tried: 5, total: 6 });
  const styles = state.calls.flatMap((c) => Object.values(c.tones).map((t) => t.style));
  expect(styles).toEqual(["grateful", "repair", "brisk"]);
});

it("only calls Baramati after the buyer accepts", () => {
  const stages = new Map<string, string>();
  let state = initialState();
  for (const event of fixture("phaltan-widen")) {
    state = reduce(state, event);
    if (event.type.startsWith("proposal.")) stages.set(event.type, stage(state));
  }
  expect(Object.fromEntries(stages)).toEqual({
    "proposal.raised": "paused", "proposal.answered": "searching",
  });
  expect(state.ended?.reason).toBe("found");
});

it("ends without calling further when the buyer declines", () => {
  const events = fixture("phaltan-declined");
  const answered = events.findIndex((e) => e.type === "proposal.answered");
  expect(events[answered]).toMatchObject({ accepted: false });
  expect(events.slice(answered + 1).map((e) => e.type)).toEqual(["summary.ready", "run.ended"]);
  expect(events.at(-1)).toMatchObject({ reason: "declined" });
});
