/** The workspace's layout (prompts/frontend-10-layout.md): the panel, its list and settings, the result line and See everything. */
import { readFileSync } from "node:fs";
import { reduceAll, type RunEvent } from "@reachable/run";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { translator } from "@/lib/i18n/index.ts";
import { recordOf } from "@/lib/run/record.ts";
import { SettingsPanel } from "@/views/app/Panel.tsx";
import { Record } from "@/views/app/Record.tsx";
import { endedLine } from "./ended.ts";
import { NO_LIMITS } from "./limits.ts";
import { findKept, forgetting, groupKept, MOST, outcomeOf, put, type Kept } from "./searches.ts";
import { KNOWN } from "./towns.ts";

const en = translator("en");
const mr = translator("mr");
const events = readFileSync(new URL("../../../../fixtures/runs/pune-budget.jsonl", import.meta.url), "utf8")
  .split("\n").filter(Boolean).map((l) => JSON.parse(l) as RunEvent);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

const DAY = 86_400_000;
const NOON = new Date(2026, 11, 27, 12, 0).getTime();
const kept = (id: string, over: Partial<Kept>): Kept => ({ id, at: NOON, text: "", limits: NO_LIMITS, speaks: "mr", item: id, outcome: "found", ...over });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("the panel's search finds a search by its item, its place or a shop it called, accents or not", () => {
  const all = [
    kept("drill", { item: "750 वॅट ड्रिल मशीन", item_en: "750 watt drill machine", place: "Narhe, Pune", shops: ["Dongarmatha Hardware", "डोंगरमाथा हार्डवेअर"] }),
    kept("net", { item: "Mosquito net", place: "Gandhipuram, Coimbatore", shops: ["Murugan Stores"] }),
  ];
  expect(findKept(all, "drill").map((k) => k.id)).toEqual(["drill"]);
  expect(findKept(all, "ड्रिल").map((k) => k.id)).toEqual(["drill"]);
  expect(findKept(all, "coimbatore").map((k) => k.id)).toEqual(["net"]);
  expect(findKept(all, "dongarmatha pune").map((k) => k.id)).toEqual(["drill"]);
  expect(findKept(all, "murugan narhe")).toEqual([]);
  expect(findKept(all, "  ")).toHaveLength(2);
  expect(findKept([kept("cafe", { item: "Café chairs" })], "cafe")).toHaveLength(1);
});

test("the list is split at midnight into Today and Earlier, keeps 50, and says how each ended", () => {
  const morning = new Date(2026, 11, 27, 0, 5).getTime();
  const all = [kept("now", { at: NOON }), kept("early", { at: morning }), kept("last-night", { at: morning - 10 * 60_000 }), kept("old", { at: NOON - 9 * DAY })];
  const { today, earlier } = groupKept(all, NOON);
  expect(today.map((k) => k.id)).toEqual(["now", "early"]);
  expect(earlier.map((k) => k.id)).toEqual(["last-night", "old"]);
  let many: Kept[] = [];
  for (let i = 0; i < 60; i++) many = put(many, kept(`k${i}`, {}));
  expect(MOST).toBe(50);
  expect(many).toHaveLength(50);
  expect(many[0]!.id).toBe("k59");
  // Saying no to going farther stopped the search: it is not "not found".
  expect((["found", "exhausted", "declined", "stopped", "open"] as const).map((outcome) => outcomeOf({ outcome }))).toEqual(["found", "none", "stopped", "stopped", "open"]);
  expect([en("list.found"), en("list.none"), en("list.stopped"), en("list.open")]).toEqual(["Found", "Not found", "Stopped", "Open"]);
});

test("the panel's fold is remembered in this browser", async () => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  const first = await import("./fold.ts");
  expect(first.read()).toBe(false);
  first.setFolded(true);
  expect(store.get("reachable.panel")).toBe("folded");
  // A new page reads it back.
  vi.resetModules();
  expect((await import("./fold.ts")).read()).toBe(true);
  (await import("./fold.ts")).setFolded(false);
  vi.resetModules();
  expect((await import("./fold.ts")).read()).toBe(false);
});

test("Delete my history asks once, and only a yes to that question deletes", async () => {
  expect(forgetting("idle", "yes")).toEqual({ now: "idle", wipe: false });
  const asked = forgetting("idle", "ask");
  expect(asked).toEqual({ now: "asking", wipe: false });
  expect(forgetting(asked.now, "no")).toEqual({ now: "idle", wipe: false });
  const done = forgetting(asked.now, "yes");
  expect(done).toEqual({ now: "done", wipe: true });
  expect(forgetting(done.now, "yes").wipe).toBe(false);

  const store = new Map<string, string>([["reachable.searches", JSON.stringify([kept("drill", {})])]]);
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  const { forget, keep } = await import("./searches.ts");
  keep(kept("net", {}));
  expect(JSON.parse(store.get("reachable.searches")!)).toHaveLength(2);
  forget();
  expect(store.get("reachable.searches")).toBe("[]");

  // The settings: the call language first, in the order the place speaks; the delete is one button, not the question.
  const settings = { town: KNOWN.pune, speaks: "mr", spoken: ["mr", "hi", "en"], onSpeaks() {}, english: true, onEnglish() {}, sound: false, onSound() {}, t: en };
  const out = renderToStaticMarkup(createElement(SettingsPanel, settings));
  expect(out).toMatch(/lang="mr"[^]*lang="hi"[^]*lang="en"/);
  expect(out).not.toContain("alertdialog");
  expect(text(out)).not.toContain(en("mode.real"));
});

test("the result line: who has it, where, the price, how far and how long it took, as recorded", () => {
  const state = reduceAll(events);
  expect(endedLine(state, en)?.parts.join(" · ")).toBe("Found · Dongarmatha Hardware, Katraj · ₹2,650 · 5.3 km · 1 min 53 s");
  expect(endedLine(state, en)?.kind).toBe("found");
  expect(endedLine(state, mr)?.parts[0]).toBe(mr("list.found"));
  // Not found and stopped have their own plain lines, with the calls made.
  const cut = (reason: string) => reduceAll(events.map((e) => (e.type === "run.ended" ? ({ ...e, reason } as RunEvent) : e)));
  // Ranvata has it for ₹4,200, over the ₹3,000 limit: not found, for that much.
  expect(endedLine(cut("exhausted"), en)?.parts.join(" · ")).toBe("Not found within ₹3,000 · Calls: 3 · 1 min 53 s");
  const noLimit = reduceAll(events.map((e) => (e.type === "brief.set" ? ({ ...e, budget_inr: undefined } as RunEvent) : e.type === "run.ended" ? ({ ...e, reason: "exhausted" } as RunEvent) : e)));
  expect(endedLine(noLimit, en)?.parts.join(" · ")).toBe("Not found · Calls: 3 · 1 min 53 s");
  expect(endedLine(cut("declined"), en)?.kind).toBe("stopped");
  expect(endedLine(reduceAll(events.filter((e) => e.type !== "run.ended")), en)).toBeNull();
});

test("See everything is the run's events in order, and nothing that isn't in them", () => {
  const r = recordOf(events);
  expect(r.simulated).toBe(true);
  expect(r.questions.map((q) => q.answer)).toEqual(["750 वॅट", "₹3,000 पर्यंत"]);
  expect(r.steps.map((s) => (s.kind === "call" ? s.lead_id : `ask:${s.about}`))).toEqual(["lead-1", "lead-4", "ask:widen_area", "lead-5"]);
  const [first, second, ask, third] = r.steps;
  expect(first).toMatchObject({ kind: "call", verdict: { has_item: "no" }, over: false });
  expect(second).toMatchObject({ kind: "call", verdict: { has_item: "yes", price_inr: 4200 }, over: true });
  expect(ask).toMatchObject({ kind: "ask", accepted: true, new_leads: 2 });
  expect(third).toMatchObject({ kind: "call", verdict: { has_item: "yes", price_inr: 2650 }, over: false });
  expect(r.end).toMatchObject({ reason: "found", seconds: 113, calls: 3 });

  // Every line it shows was said on a call, as recorded.
  const turns = new Set(events.flatMap((e) => (e.type === "call.turn" ? [e.text] : [])));
  for (const s of r.steps) if (s.kind === "call") for (const line of s.said) expect(turns.has(line.text)).toBe(true);
  // A shop that was listed but never called isn't a step.
  const called = new Set(events.flatMap((e) => (e.type === "call.started" ? [e.lead_id] : [])));
  expect(r.steps.every((s) => s.kind === "ask" || called.has(s.lead_id))).toBe(true);

  const out = text(renderToStaticMarkup(createElement(Record, { events, english: true, onBack() {}, t: en })));
  for (const want of ["Simulated", "Has it: yes, 97% sure, ₹4,200", "over your limit", "You said yes", "Found · Dongarmatha Hardware, Katraj · ₹2,650 · 5.3 km · 1 min 53 s", "Took 1 min 53 s · calls: 3"]) expect(out).toContain(want);
  // With the events taken away, nothing is made up: no shop, price or verdict.
  const bare = text(renderToStaticMarkup(createElement(Record, { events: events.filter((e) => e.type === "run.started" || e.type === "brief.set"), english: true, onBack() {}, t: en })));
  expect(bare).not.toMatch(/₹2,650|Dongarmatha|Has it|Found/);
});

test("a search older than a day opens from what this browser kept", () => {
  const old = kept("run-old", { at: NOON - 3 * DAY, events });
  expect(groupKept([old], NOON).earlier).toEqual([old]);
  const out = text(renderToStaticMarkup(createElement(Record, { events: old.events!, english: false, onBack() {}, t: mr })));
  expect(out).toContain(mr("record.title"));
  expect(out).toContain("डोंगरमाथा हार्डवेअर");
});

test("over the limit is never found: amber, 'Over your limit', and Not found when no shop is within it", async () => {
  const { Ledger } = await import("@/components/Ledger.tsx");
  const { endOf } = await import("@/lib/run/outcome.ts");
  // The same run with a ₹2,500 limit: Dongarmatha (₹2,650) and Ranvata (₹4,200) both have it, both over.
  const tight = reduceAll(events.map((e) => (e.type === "brief.set" ? ({ ...e, budget_inr: 2500 } as RunEvent) : e)));
  expect(endOf(tight)).toBe("none");
  expect(endedLine(tight, en)?.kind).toBe("none");
  expect(endedLine(tight, en)?.parts.join(" · ")).toBe("Not found within ₹2,500 · Calls: 3 · 1 min 53 s");
  const out = renderToStaticMarkup(createElement(Ledger, { state: tight, t: en }));
  expect(out.match(/<section[^>]*data-over="true"/g)).toHaveLength(2);
  // No card that has it is drawn as found: every "yes" card is an over-limit one.
  expect(out).not.toMatch(/<section[^>]*data-verdict="yes"(?![^>]*data-over)[^>]*>/);
  expect(text(out)).not.toContain(en("verdict.yes"));
  expect(text(out)).toContain(en("verdict.over"));
  expect(recordOf(tight.events).steps.filter((s) => s.kind === "call" && s.over)).toHaveLength(2);

  // With ₹3,000, as recorded, Dongarmatha is found and Ranvata stays amber among the others.
  const asRecorded = reduceAll(events);
  expect(endOf(asRecorded)).toBe("found");
  const kept = renderToStaticMarkup(createElement(Ledger, { state: asRecorded, t: en }));
  expect(kept.match(/<section[^>]*data-verdict="yes"[^>]*>/g)).toHaveLength(1);
  expect(kept).not.toMatch(/<section[^>]*data-over/);
  expect(kept).toMatch(/<tr[^>]*data-over="true"/);
});

test("verified access changes the shared action and only demos offer adjustable radius and time", async () => {
  const { Ask } = await import("@/views/app/Ask.tsx");
  const props = { wanted: { text: "Drill", limits: NO_LIMITS, speaks: "mr" }, onChange() {}, onFind() {}, problem: null, recordings: [], town: KNOWN.pune, choice: true, onWatch() {}, t: en };
  const demo = renderToStaticMarkup(createElement(Ask, props));
  expect(demo).toContain("Start demo search");
  expect(demo).toContain('data-part="km"');
  const access = { status: "active" as const, invite: { label: "Test", on: true, kind: "person" as const, left_today: 3, per_day: 5 },
    async refresh() {}, async recover() {}, denied() { return false; } };
  const real = renderToStaticMarkup(createElement(Ask, { ...props, access, real: { shops: [], placed: true, onPreview() {}, onLooking() {} } }));
  expect(real).toContain("Find shops");
  expect(real).toContain("3 of 5 left today");
  expect(real).not.toContain('data-part="km"');
  expect(real).not.toContain('data-part="by"');
  for (const out of [demo, real]) {
    expect(out).toContain("<textarea");
    expect(out).toContain('data-part="price"');
    expect(out).not.toContain(en("mode.label"));
  }
  const cap = renderToStaticMarkup(createElement(Ask, { ...props, access: { ...access, status: "invite_cap" } }));
  expect(cap).toContain("Try the same search in demo");
  expect(cap).toContain("mailto:dnyaneshvn01@gmail.com");
  const fromAddress = renderToStaticMarkup(createElement(Ask, { ...props, access: { ...access, status: "address_cap" } }));
  expect(fromAddress).toContain(en("unified.addressCap"));
  expect(fromAddress).toContain(en("unified.same"));
  expect(fromAddress).not.toContain(en("unified.shared"));

  const earlierCap = renderToStaticMarkup(createElement(Ask, { ...props, access, fallback: "invite_cap" }));
  expect(earlierCap).toContain(en("unified.previousCap"));
  expect(earlierCap).toContain(en("unified.same"));
  expect(earlierCap).not.toContain(en("unified.cap"));
});

test("a search that stops with shops over the limit draws them amber in the short list, never green, and says Stopped", async () => {
  const { RunPage } = await import("@/views/app/RunPage.tsx");
  // As the real run of 27 Dec went: a ₹2,500 limit, two shops with it for more, a second "go farther?" left unanswered.
  const stopped = reduceAll(events
    .filter((e) => e.type !== "summary.ready")
    .map((e) => (e.type === "brief.set" ? ({ ...e, budget_inr: 2500 } as RunEvent) : e.type === "run.ended" ? ({ ...e, reason: "stopped" } as RunEvent) : e)));
  const run = { state: stopped, clock: { now: () => Date.parse(stopped.ended!.at), speed: 1 }, playing: false, shown: { as: "both" as const, choose() {} }, begin() {}, begun: true, answer() {}, answering: false, recorded: null };
  const out = renderToStaticMarkup(createElement(RunPage, { run, stage: "result", honest: { plan: "", live: "", result: "" }, onChange() {}, onAgain() {}, t: en }));
  expect(out.match(/<li[^>]*data-verdict="yes"[^>]*>/g)?.every((li) => li.includes('data-over="true"'))).toBe(true);
  expect(out.match(/<li[^>]*data-verdict="yes"[^>]*>/g)).toHaveLength(2);
  expect(out).toMatch(/<header[^>]*data-end="stopped"/);
  expect(text(out)).toContain("Stopped · Calls: 3 · 1 min 53 s");
  expect(text(out)).not.toContain(en("verdict.yes"));
});
