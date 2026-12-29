/** Real-search map and widget, including a place the buyer chose. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { OnlineShops } from "@/components/OnlineShops.tsx";
import { translator } from "@/lib/i18n/index.ts";
import { readRealSearch, type PreviewShop, type RealSearch } from "@/lib/live/real-search.ts";
import { previewModel, realModel } from "@/scene/real.ts";
import { browseShot } from "@/views/shots.ts";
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
  { id: "web_b", name: "Insta Tools", source: "web", source_domain: "instagram.com", unlocated: true, ...origin },
  { id: "web_c", name: "Page Tools", source: "web", source_domain: "facebook.com", unlocated: true },
  { id: "web_d", name: "Listing Tools", source: "web" },
];

test("mixed previews map exact and approximate spots and show unlocated web listings in the widget", () => {
  const model = previewModel(origin, shops);
  expect(model.shops.map(s => [s.id, s.approx])).toEqual([["osm-n1", false], ["web_a", true]]);
  expect(model.online.map(s => [s.id, s.domain])).toEqual([
    ["web_b", "instagram.com"], ["web_c", "facebook.com"], ["web_d", null],
  ]);
  const widget = (items: typeof model.online) => renderToStaticMarkup(createElement(OnlineShops, { shops: items, t: en }));
  const html = widget(model.online);
  expect(text(html)).toContain("Found online Insta Tools instagram.com Exact location unknown");
  expect(text(html)).toContain("Listing Tools Exact location unknown");
  expect(html.match(/<svg/g)).toHaveLength(3);
  expect(html).not.toMatch(/Exact Tools|Near Chowk Tools|checkbox|km/);
  expect(widget(previewModel(origin, shops.slice(0, 2)).online)).toBe("");

  const onlyOnline = previewModel(origin, shops.slice(2));
  expect(onlyOnline.shops).toEqual([]);
  expect(browseShot(Infinity)(onlyOnline, true).points).toEqual([onlyOnline.origin]);
  expect(widget(onlyOnline.online)).toContain("Insta Tools");
});

const status = (over: Partial<RealSearch> = {}): RealSearch => ({
  id: "rs_x", status: "calling", item: "Drill", budget_inr: 3000, place: "Narhe", language: "mr-IN", limit: 7, reason: null,
  origin, calls: [], skipped: [], deal: null, best_over: null, questions: [], ...over,
});
const onlineCall = (state: Partial<RealSearch["calls"][number]>) => ({
  request_id: "req_online", shop_id: "web_b", shop: "Insta Tools", source: "web" as const, source_domain: "instagram.com", road_km: 2.3, ...origin, unlocated: true, status: "calling" as const, reached: false,
  has_item: "unknown" as const, price_inr: null, line: null, transcript: [], ...state,
});

test("an online call reuses its preview mark and updates its card without map geometry", () => {
  const preview = previewModel(origin, shops).online[0]!;
  for (const [row, state, message] of [
    [onlineCall({}), "dialing", "Ringing"],
    [onlineCall({ status: "connected", reached: true }), "connected", "On the call"],
    [onlineCall({ status: "done", reached: true, has_item: "yes", price_inr: 2800 }), "yes", "Has it"],
    [onlineCall({ status: "done", reached: true, has_item: "yes", price_inr: 3200 }), "no", "Over your limit"],
    [onlineCall({ status: "failed", has_item: "no" }), "unknown", "Didn't pick up"],
  ] as const) {
    const search = status({ calls: [row], deal: state === "yes" ? row : null });
    const model = realModel(search)!;
    expect(model.online).toMatchObject([{ seed: preview.seed, state }]);
    expect(model.online[0]).not.toHaveProperty("x");
    expect(model.online[0]).not.toHaveProperty("z");
    expect(model.shops).toEqual([]);
    expect(model.threads).toEqual([]);
    expect(model.active).toBeNull();
    expect(model.target).toBeNull();
    const html = renderToStaticMarkup(createElement(OnlineShops, { shops: model.online, t: en }));
    expect(html.includes('data-live="true"')).toBe(state === "dialing" || state === "connected");
    expect(text(html)).toContain(message);
    const record = text(renderToStaticMarkup(createElement(SearchRecord, { search, t: en })));
    expect(record).toContain(row.shop);
    expect(record).not.toContain("2.3");
  }
});

test("only a web source or a listing domain qualifies an unlocated row for the online widget", () => {
  const search = status({ calls: [
    onlineCall({ source: undefined, shop_id: null, request_id: "domain-only" }),
    onlineCall({ source: "osm", source_domain: null, shop_id: null, shop: "Referred Tools", request_id: "referred" }),
  ], skipped: [
    { shop_id: "web_d", source: "web", shop: "Listed Tools", road_km: null, reason: "Recent call", unlocated: true },
    { shop_id: null, source: "osm", shop: "Other Tools", road_km: null, reason: "No number", unlocated: true },
  ] });
  const model = realModel(search)!;
  expect(model.online.map(shop => shop.name)).toEqual(["Insta Tools", "Listed Tools"]);
  expect(model.shops).toEqual([]);
  const record = text(renderToStaticMarkup(createElement(SearchRecord, { search, t: en })));
  expect(record).toContain("Referred Tools");
  expect(record).toContain("Other Tools");
});

test("the buyer's own phone has no shop route and keeps its result and transcript", () => {
  const call = onlineCall({ ...origin, unlocated: false, source: undefined, source_domain: null, status: "done",
    reached: true, transcript: [{ speaker: "shop", text: "Yes, I have that drill." }] });
  const search = status({ own_phone: true, status: "done", calls: [call] });
  const model = realModel(search)!;
  expect(model.shops).toHaveLength(1);
  expect(model.threads).toEqual([]);
  expect(model.online).toEqual([]);
  const html = text(renderToStaticMarkup(createElement(SearchRecord, { search, t: en, token: "test" })));
  expect(html).toContain(en("self.name"));
  expect(html).toContain("Yes, I have that drill.");
  expect(html).toContain(en("self.play"));
  expect(html).not.toContain(call.shop);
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
  const model = realModel({ ...read, origin })!;
  expect(model.shops).toEqual([]);
  expect(model.online).toEqual([]);
  expect(model.threads).toEqual([]);
});

test("Real shops on a place nobody chose: the picker is open by itself, Use my location first, with the real note", () => {
  const props = { chosen: false, town: KNOWN.pune, onChoose() {}, t: mr };
  const asked = renderToStaticMarkup(createElement(Place, { ...props, ask: true, mode: "real" }));
  expect(asked).toContain("data-picker");
  // The location comes before the search field.
  expect(asked.indexOf("data-locate")).toBeLessThan(asked.indexOf('type="search"'));
  expect(text(asked)).toContain(mr("app.town.note.real"));
  expect(text(asked)).not.toContain(mr("app.town.note"));
  // Demo: closed until pressed, and its note as before.
  expect(renderToStaticMarkup(createElement(Place, props))).not.toContain("data-picker");
  const demo = renderToStaticMarkup(createElement(Place, { ...props, ask: true, mode: "demo", t: en }));
  expect(text(demo)).toContain("Shops in a demo search are simulated, wherever it is.");
  expect(en("app.town.note.real")).toBe("Reachable will call real shops near this place.");
});
