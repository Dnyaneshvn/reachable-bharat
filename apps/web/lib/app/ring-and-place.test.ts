/** Every shop on the map, and a real search from a place the buyer chose (prompts/frontend-14-ring-and-place.md). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { translator } from "@/lib/i18n/index.ts";
import { readRealSearch, type PreviewShop, type RealSearch } from "@/lib/live/real-search.ts";
import { flat } from "@/scene/model.ts";
import { previewModel, realModel } from "@/scene/real.ts";
import { SearchRecord } from "@/views/RealSearchView.tsx";
import { Place } from "@/views/app/Place.tsx";
import { KNOWN } from "./towns.ts";

const en = translator("en");
const mr = translator("mr");
const origin = { lat: 18.45, lng: 73.83 };
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const shops: PreviewShop[] = [
  { id: "osm-n1", name: "Exact Tools", source: "osm", lat: 18.452, lng: 73.833, road_km: 0.4 },
  { id: "web_a", name: "Near Chowk Tools", source: "web", source_domain: "justdial.com", lat: 18.46, lng: 73.84, approx: true },
  { id: "web_b", name: "Insta Tools", source: "web", source_domain: "instagram.com", unlocated: true },
  { id: "web_c", name: "Page Tools", source: "web", source_domain: "facebook.com", unlocated: true },
  { id: "web_d", name: "Listing Tools", source: "web", unlocated: true },
];

test("three looks, never mixed: exact marks, approximate glows, and the unlocated evenly round an orbit clear of the town", () => {
  const model = previewModel(origin, shops);
  const look = (id: string) => model.shops.find((s) => s.id === id)!;
  expect([look("osm-n1").approx, !!look("osm-n1").ring]).toEqual([false, false]);
  expect([look("web_a").approx, !!look("web_a").ring]).toEqual([true, false]);
  const ring = model.shops.filter((s) => s.ring);
  expect(ring.map((s) => s.id)).toEqual(["web_b", "web_c", "web_d"]);
  expect(ring.every((s) => !s.approx)).toBe(true);
  expect(ring.map((s) => s.web)).toEqual(["instagram.com", "facebook.com", null]);
  // On one circle round the place, farther out than any shop with a place, and evenly spaced.
  const centre = flat(origin);
  const far = Math.max(...[shops[0]!, shops[1]!].map((s) => Math.hypot(flat(s as typeof origin).x - centre.x, flat(s as typeof origin).z - centre.z)));
  const radii = ring.map((s) => Math.hypot(s.x - centre.x, s.z - centre.z));
  for (const r of radii) expect(r).toBeCloseTo(model.orbit!, 3);
  expect(model.orbit!).toBeGreaterThan(far);
  const angles = ring.map((s) => Math.atan2(s.z - centre.z, s.x - centre.x));
  const gaps = angles.map((a, i) => (((angles[(i + 1) % angles.length]! - a) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
  for (const g of gaps) expect(g).toBeCloseTo((2 * Math.PI) / 3, 5);
  // No unlocated shop: no orbit.
  expect(previewModel(origin, shops.slice(0, 2)).orbit).toBeNull();
});

const status = (over: Partial<RealSearch> = {}): RealSearch => ({
  id: "rs_x", status: "calling", item: "Drill", budget_inr: 3000, place: "Narhe", language: "mr-IN", limit: 7, reason: null,
  origin, calls: [], skipped: [], deal: null, best_over: null, questions: [], ...over,
});
const ringCall = (state: Partial<RealSearch["calls"][number]>) => ({
  request_id: "req_ring", shop_id: "web_b", shop: "Insta Tools", road_km: null, unlocated: true, status: "calling" as const, reached: false,
  has_item: "unknown" as const, price_inr: null, line: null, transcript: [], ...state,
});

test("a ring shop is called like any other: its thread from the buyer, ringing, connected, yes", () => {
  for (const [row, want] of [[{}, "dialing"], [{ status: "connected" as const, reached: true }, "connected"], [{ status: "done" as const, reached: true, has_item: "yes" as const, price_inr: 2800 }, "yes"]] as const) {
    const model = realModel(status({ calls: [ringCall(row)] }))!;
    const shop = model.shops.find((s) => s.id === "req_ring")!;
    expect(shop.ring).toBe(true);
    expect(shop.state).toBe(want);
    expect(model.threads).toMatchObject([{ kind: "call", from: null, to: "req_ring", state: want }]);
  }
});

test("a status from before backend-17 draws nothing it doesn't know, and nothing throws", async () => {
  // No origin, no positions, no referred_from, no line_en; a calling row without its transcript; no skipped or questions.
  const old = { id: "rs_old", status: "calling", item: "Drill", budget_inr: 3000, place: "Narhe", language: "mr-IN", limit: 7, reason: null,
    calls: [{ request_id: "req_1", shop: "Example Tools", road_km: 0.4, status: "calling", reached: false, has_item: "unknown", price_inr: null, line: null }],
    deal: null, best_over: null };
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(old), { status: 200, headers: { "content-type": "application/json" } })));
  const read = await readRealSearch("rs_old", "Tk_9f2c1a7e5b3d8c0e4a6b");
  expect(read.calls[0]!.transcript).toEqual([]);
  expect(read.skipped).toEqual([]);
  expect(read.questions).toEqual([]);
  expect(realModel(read)).toBeNull();
  expect(() => renderToStaticMarkup(createElement(SearchRecord, { search: read, t: en }))).not.toThrow();
  expect(text(renderToStaticMarkup(createElement(SearchRecord, { search: read, t: en })))).toContain("Example Tools");
  // With an origin but no positions on the rows: every shop on the orbit, still nothing invented on a street.
  const model = realModel({ ...read, origin })!;
  expect(model.shops.every((s) => s.ring)).toBe(true);
});

test("Real shops on a place nobody chose: the picker is open by itself, Use my location first, with the real note", () => {
  const props = { towns: Object.values(KNOWN), town: KNOWN.pune, onChoose() {}, t: mr };
  const asked = renderToStaticMarkup(createElement(Place, { ...props, ask: true, mode: "real" }));
  expect(asked).toContain("data-picker");
  // The location comes before the search field and the towns.
  expect(asked.indexOf("data-locate")).toBeLessThan(asked.indexOf('type="search"'));
  expect(text(asked)).toContain(mr("app.town.note.real"));
  expect(text(asked)).not.toContain(mr("app.town.note"));
  // Demo: closed until pressed, and its note as before.
  expect(renderToStaticMarkup(createElement(Place, props))).not.toContain("data-picker");
  const demo = renderToStaticMarkup(createElement(Place, { ...props, ask: true, mode: "demo", t: en }));
  expect(text(demo)).toContain("Shops in a demo search are simulated, wherever it is.");
  expect(en("app.town.note.real")).toBe("Reachable will call real shops near this place.");
});
