/** A search from anywhere in India, against the backend's fixtures (fixtures/api/anywhere, docs/API.md "Anywhere"). */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { translator } from "@/lib/i18n/index.ts";
import { decode } from "@/lib/map/load.ts";
import { inScene } from "@/lib/map/area.ts";
import { project } from "@/lib/map/project.ts";
import { Ask, RealAsk, RealShops, spokenAt } from "@/views/app/Ask.tsx";
import { AREA_NOTE, AreaNote } from "@/views/app/AreaNote.tsx";
import { ModeSwitch } from "@/views/app/Mode.tsx";
import { callsLine } from "@/views/app/Place.tsx";
import { NO_LIMITS } from "./limits.ts";
import { placeLine, readArea, readPlaces, round } from "./places.ts";
import { fromPlace } from "./towns.ts";
import { findMe } from "./use-place.ts";

const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../../fixtures/api/anywhere/${name}.json`, import.meta.url), "utf8"));
const en = translator("en");

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

test("the search box's places, best first, with their language", () => {
  const places = readPlaces(fixture("places-gandhipu"));
  expect(places).toHaveLength(8);
  expect(places[0]).toMatchObject({ name: "Gandhipuram", area: "Coimbatore", state: "Tamil Nadu", lat: 11.018, lng: 76.968 });
  expect(placeLine(places[0]!)).toBe("Coimbatore, Coimbatore North, Tamil Nadu");
  expect(callsLine(fromPlace(places[0]!), en)).toBe("Calls in Tamil");
  expect(readPlaces(fixture("places-sarasvatipuram"))[0]!.language.lang).toBe("kn-IN");
  expect(readPlaces(fixture("places-none"))).toEqual([]);
  expect(readPlaces(fixture("error-unavailable"))).toEqual([]);
});

test("a state whose language isn't supported says its calls are in Hindi, and why", () => {
  const odisha = readPlaces(fixture("places-gandhipu")).find((p) => p.state === "Odisha")!;
  expect(odisha.language).toMatchObject({ lang: "hi-IN", fallback: true, state_lang: "od-IN" });
  expect(callsLine(fromPlace(odisha), en)).toBe("Calls in Hindi: Odia isn't supported yet.");
  expect(callsLine(fromPlace({ ...odisha, language: { ...odisha.language, state_lang: undefined } }), translator("hi"))).toBe("कॉल हिंदी में: Odisha की भाषा अभी उपलब्ध नहीं है।");
});

test("a chosen place reads like an address and starts the search there", () => {
  const town = fromPlace(readPlaces(fixture("places-gandhipu"))[0]!);
  expect(town).toMatchObject({ id: "osm-n295998158", name: "Coimbatore", from: "Gandhipuram", lang: "ta-IN" });
  expect(town.place).toBeDefined();
});

test("an area: invented shops marked so, and real shops with name, kind and distance only", () => {
  for (const [name, lang] of [["area-gandhipuram", "ta-IN"], ["area-sarasvatipuram", "kn-IN"]] as const) {
    const area = readArea(fixture(name))!;
    expect(area.place.language.lang).toBe(lang);
    expect(area.demo.length).toBeGreaterThanOrEqual(6);
    expect(area.real!.length).toBe(40);
    for (const shop of area.real!) expect(Object.keys(shop).sort()).toEqual(expect.arrayContaining(["id", "kind", "lat", "lng", "name", "road_km"]));
    // Not a phone number, not a price, nothing a shop said.
    for (const shop of area.real!) expect(Object.keys(shop).every((k) => ["id", "name", "name_local", "kind", "lat", "lng", "road_km"].includes(k))).toBe(true);
    expect(area.map?.roads.length).toBeGreaterThan(1000);
    expect(area.map?.buildings).toEqual([]);
  }
});

test("a shop that isn't marked simulated is never shown as a demo shop", () => {
  const body = fixture("area-gandhipuram") as { demo: { shops: Record<string, unknown>[] } };
  const one = { ...body, demo: { ...body.demo, shops: body.demo.shops.map((s, i) => (i === 0 ? { ...s, simulated: false } : s)) } };
  expect(readArea(one)!.demo.map((s) => s.id)).not.toContain(body.demo.shops[0]!.id);
});

test("without OpenStreetMap: no streets, no real shops, and the demo still there", () => {
  const area = readArea(fixture("area-real-unavailable"))!;
  expect(area.map).toBeNull();
  expect(area.real).toBeNull();
  expect(area.demo.length).toBeGreaterThan(0);
  expect(text(html(createElement(RealShops, { shops: area.real, place: "Gandhipuram", t: en })))).toBe("Real shops couldn't load right now");
});

test("a place's roads land where its shops are projected", () => {
  const area = readArea(fixture("area-gandhipuram"))!;
  const map = area.map!;
  const moved = inScene(map);
  const [x0, y0] = project(map.origin.lng, map.origin.lat);
  // The first road's first point, from the place's own metres into the scene's.
  const before = decode(map.roads[0]!, map.unit, 1);
  const after = decode(moved.roads[0]!, moved.unit, 1);
  const lng = map.origin.lng + before[0]! / (111_320 * Math.cos((map.origin.lat * Math.PI) / 180));
  const lat = map.origin.lat + before[1]! / 110_665;
  const [x, y] = project(lng, lat);
  expect(after[0]).toBeCloseTo(x, 3);
  expect(after[1]).toBeCloseTo(y, 3);
  expect(Math.hypot(after[0]! - x0, after[1]! - y0)).toBeLessThan(12_000);
  expect(moved.roads[0]![0]).toBe(map.roads[0]![0]);
});

test("Real shops: the wording above the list, exactly, and the OpenStreetMap credit", () => {
  const area = readArea(fixture("area-sarasvatipuram"))!;
  const out = text(html(createElement(RealAsk, { shops: area.real, onDemo() {}, place: "Sarasvatipuram", t: en })));
  // What is next comes first, before the button and the list.
  expect(out.startsWith("Next: Reachable will phone these shops through Sarvam Voice Agents. Until then, try the demo: the same search with simulated shops.")).toBe(true);
  expect(out.indexOf("Calling with Sarvam Voice Agents: next")).toBeLessThan(out.indexOf("Murugan Medicals"));
  expect(out).toContain("Murugan Medicals Chemist about 0.5 km");
  expect(out).toContain("© OpenStreetMap contributors");
  expect(out).not.toMatch(/₹|\+91|has it|doesn't have/i);
});

test("in Real shops there is nothing to fill in: the note, a disabled button, the demo link and the list", () => {
  const town = fromPlace(readPlaces(fixture("places-sarasvatipuram"))[0]!);
  const area = readArea(fixture("area-sarasvatipuram"))!;
  const props = { wanted: { text: "drill", limits: NO_LIMITS, speaks: "kn" }, onChange() {}, onFind() {}, problem: null, recordings: [], town, choice: true, onWatch() {}, t: en };
  const real = html(createElement(Ask, { ...props, real: { shops: area.real, onDemo() {} } }));
  expect(real).toMatch(/<button[^>]*disabled=""[^>]*>[^<]*Calling with Sarvam Voice Agents: next/);
  expect(text(real)).toContain("Try the demo in Sarasvatipuram");
  // No search form: no field, no price, day or distance, no call language, no Find it.
  for (const gone of ["<form", "<input", "<textarea", "What do you need?", "Any price", "within 5 km", "Call the shops in", "Calls in Kannada", "Find it"]) expect(real).not.toContain(gone);
  // The search form, in Demo, has them. The call language is chosen in Settings now, the place's own first.
  const demo = html(createElement(Ask, props));
  expect(text(demo)).toContain("Calls in Kannada");
  expect(spokenAt(town)).toEqual(["kn", "hi", "en"]);
  expect(demo).not.toContain("Calling with Sarvam Voice Agents");
  expect(demo).not.toMatch(/type="submit"[^>]*disabled/);
});

test("Find it waits for the place: off while it is coming or failed, with the line that says why", () => {
  const town = fromPlace(readPlaces(fixture("places-gandhipu"))[0]!);
  const props = { wanted: { text: "drill", limits: NO_LIMITS, speaks: "ta" }, onChange() {}, onFind() {}, problem: null, recordings: [], town, choice: true, onWatch() {}, t: en };
  const find = (out: string) => out.match(/<button[^>]*type="submit"[^>]*>Find it<\/button>/)?.[0] ?? "";
  const waiting = find(html(createElement(Ask, { ...props, waiting: { note: AREA_NOTE } })));
  expect(waiting).toContain('disabled=""');
  expect(waiting).toContain(`aria-describedby="${AREA_NOTE}"`);
  const ready = find(html(createElement(Ask, props)));
  expect(ready).not.toContain("disabled");
  // As it reads: one line, its button inside the sentence.
  const note = (around: Parameters<typeof AreaNote>[0]["around"], t = en) => html(createElement(AreaNote, { around, mode: "demo", place: "Gandhipuram", t })).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");
  expect(note({ status: "loading", again() {} } as never)).toBe("Getting this place ready…");
  // A limit reached says the same as a failure: trying again later, or a town, is the way out of both.
  for (const busy of [false, true]) {
    expect(note({ status: "failed", busy, again() {} } as never)).toBe("Couldn't load this place right now. Try again, or pick Pune, Phaltan or Baramati.");
  }
  expect(html(createElement(AreaNote, { around: { status: "failed", busy: false, again() {} } as never, mode: "demo", place: "Gandhipuram", t: en }))).toMatch(/<button[^>]*>Try again<\/button>, or pick/);
  expect(note({ status: "failed", busy: true, again() {} } as never, translator("mr"))).toBe("हे ठिकाण सध्या लोड होऊ शकले नाही. पुन्हा प्रयत्न करा, किंवा पुणे, फलटण किंवा बारामती निवडा.");
  expect(note({ status: "failed", busy: true, again() {} } as never, translator("hi"))).toBe("यह जगह अभी लोड नहीं हो सकी। फिर कोशिश कीजिए, या पुणे, फलटण या बारामती चुनिए।");
});

test("\"Simulated\" is काल्पनिक in Marathi and Hindi", () => {
  for (const lang of ["mr", "hi"] as const) {
    const t = translator(lang);
    expect(t("shop.simulated")).toBe("काल्पनिक");
    expect(t("area.demo", { n: 6, place: "Gandhipuram" })).toContain("काल्पनिक");
    expect(t("area.demo", { n: 6, place: "Gandhipuram" })).not.toContain("कृत्रिम");
  }
  expect(en("area.demo", { n: 6, place: "Gandhipuram" })).toBe("6 invented shops around Gandhipuram, each simulated. The agent is real.");
});

test("the switch: Demo and Real shops, one pressed", () => {
  const demo = html(createElement(ModeSwitch, { mode: "demo", onMode() {}, t: en }));
  expect(text(demo)).toBe("Demo Real shops");
  expect(demo).toMatch(/aria-pressed="true"[^>]*>Demo</);
  expect(demo).toMatch(/aria-pressed="false"[^>]*>Real shops</);
  const mr = html(createElement(ModeSwitch, { mode: "real", onMode() {}, t: translator("mr") }));
  expect(mr).toMatch(/aria-pressed="true"[^>]*>खरी दुकाने</);
});

describe_location();
function describe_location() {
  const calls: string[] = [];
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test");
    calls.length = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      const name = url.includes("lat=48.857") ? "reverse-outside" : "reverse-coimbatore";
      return new Response(JSON.stringify(fixture(name)), { status: name === "reverse-outside" ? 422 : 200 });
    });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  const at = (latitude: number, longitude: number) => ({ getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude, longitude } } as GeolocationPosition) }) as unknown as Geolocation;

  test("my location: rounded to 3 decimals before it is sent, then the place there", async () => {
    const got = await findMe(at(11.018_4321, 76.967_8765));
    expect(calls).toEqual(["http://api.test/api/places/reverse?lat=11.018&lng=76.968"]);
    expect(got).toMatchObject({ name: "Gandhipuram", state: "Tamil Nadu" });
    expect(round(12.3005)).toBe(12.301);
  });

  test("my location refused, unavailable or outside India: said so, and nothing is sent", async () => {
    const refused = { getCurrentPosition: (_: PositionCallback, no: PositionErrorCallback) => no({ code: 1 } as GeolocationPositionError) } as unknown as Geolocation;
    expect(await findMe(refused)).toBe("refused");
    const lost = { getCurrentPosition: (_: PositionCallback, no: PositionErrorCallback) => no({ code: 2 } as GeolocationPositionError) } as unknown as Geolocation;
    expect(await findMe(lost)).toBe("failed");
    expect(await findMe(undefined)).toBe("failed");
    expect(calls).toEqual([]);
    expect(await findMe(at(48.8566, 2.3522))).toBe("outside");
    expect(en("place.refused")).toBe("Your location wasn't shared. Search for the place instead.");
  });
}
