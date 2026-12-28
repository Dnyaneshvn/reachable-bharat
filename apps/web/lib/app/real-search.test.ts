import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { translator } from "@/lib/i18n/index.ts";
import { previewModel, realModel } from "@/scene/real.ts";
import { answerRealSearch, previewShops, readRealSearch, searchBody, startRealSearch, type RealSearch, type SearchCall } from "@/lib/live/real-search.ts";
import { SearchRecord } from "@/views/RealSearchView.tsx";
import { ReferralCard } from "@/views/app/Referral.tsx";

const t = translator("en");
const context = { place: { label: "Narhe", lat: 18.45, lng: 73.83 }, lang: "mr-IN" };
const row: SearchCall = {
  shop_id: "osm-n1", lat: 18.451, lng: 73.832, request_id: "req_test", shop: "Example Tools", road_km: 1, status: "done", reached: true, has_item: "yes",
  line: "We have it", price_inr: 3000, transcript: [{ speaker: "shop", text: "हो" }],
};
const search: RealSearch = {
  origin: context.place, id: "rs_example", status: "done", item: "Drill", budget_inr: 3000, place: "Narhe", language: "mr-IN", limit: 7,
  calls: [row], skipped: [{ shop_id: "osm-n2", unlocated: true, shop: "Other Tools", road_km: 1.1, reason: "Called this week." }],
  deal: row, best_over: null, reason: "deal", questions: [],
};
const render = (changes: Partial<RealSearch>) => renderToStaticMarkup(createElement(SearchRecord, { search: { ...search, ...changes }, t }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

test("consent is mandatory, the invite starts the search and only the status token reads or answers it", async () => {
  expect(searchBody("Drill", "", false, context)).toBeNull();
  expect(searchBody(" ", "3000", true, context)).toBeNull();
  const body = searchBody(" Drill ", "3000", true, context)!;
  expect(body).toEqual({ ...context, item: "Drill", budget_inr: 3000, consent: true });
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
  vi.stubGlobal("localStorage", { getItem: () => "invite-secret" });
  const mock = vi.fn<typeof fetch>(async () => Response.json(search));
  vi.stubGlobal("fetch", mock);
  await startRealSearch({ ...body, shop_ids: ["osm-n1"] });
  await readRealSearch(search.id, "status-secret");
  const said = { proposal_id: "ref", accepted: true as const, choice: 1 };
  await answerRealSearch(search.id, "status-secret", said);
  expect(new Headers(mock.mock.calls[0]![1]?.headers).get("X-Reachable-Invite")).toBe("invite-secret");
  for (const [url, init] of mock.mock.calls.slice(1)) {
    expect(url).not.toContain("secret");
    expect(new Headers(init?.headers).get("X-Request-Token")).toBe("status-secret");
  }
  expect(mock.mock.calls[2]![0]).toMatch(/rs_example\/answer$/);
  expect(JSON.parse(String(mock.mock.calls[2]![1]!.body))).toEqual(said);
});

test("only a confirmed match is green, and skipped shops never consume calls", () => {
  const html = render({});
  expect(html).toContain('data-end="found"');
  expect(html).toContain("1 of 7 in this search");
  expect(html).toContain("Called this week.");
  expect(html).toContain("हो");
  for (const price_inr of [null, 3100]) expect(render({ deal: { ...row, price_inr } })).not.toContain('data-end="found"');
  expect(render({ deal: null, best_over: { ...row, price_inr: 3100 } })).toContain("Best price above your budget");
  expect(render({ deal: null, calls: [{ ...row, status: "failed", reached: false, line: null, has_item: "unknown" }] })).toContain("pick up");
  expect(render({ deal: null, status: "stopped", reason: "invite_cap" })).toContain("used all your real calls");
  expect(render({ deal: null, status: "stopped", reason: "none_farther" })).toContain("within 10 km");
});

test("looking farther offers only yes and no", () => {
  const out = renderToStaticMarkup(createElement(ReferralCard, {
    asked: { proposal_id: "farther", message: "Look farther?", place: { name: "Katraj", lat: 18.45, lng: 73.8 } },
    id: search.id, token: "test", lang: "en-IN", t, farther: true, onDone() {},
  }));
  expect(out).toContain("Yes, look farther");
  expect(out).not.toContain("Not this place");
  expect(out).toContain(">No</button>");
});

test("preview never sends consent or budget, start keeps selected order, and display text excludes numbers", async () => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
  vi.stubGlobal("localStorage", { getItem: () => "invite-secret" });
  const mock = vi.fn<typeof fetch>(async () => Response.json(search));
  mock.mockResolvedValueOnce(Response.json({ shops: [
    { id: "web_a", source: "web", name: "Example +91 00000 00000", approx: true, ...context.place },
    { id: "web_b", source: "web", name: "Unknown", unlocated: true, ...context.place },
    { id: "web_c", source: "web", name: "Missing" },
  ], web: "used", credits_left_today: 31 }));
  vi.stubGlobal("fetch", mock);
  const body = searchBody("Drill", "3000", true, context)!;
  const result = await previewShops(body);
  expect(mock.mock.calls[0]![0]).toMatch(/real-search\/shops$/);
  expect(new Headers(mock.mock.calls[0]![1]?.headers).get("X-Reachable-Invite")).toBe("invite-secret");
  expect(JSON.parse(String(mock.mock.calls[0]![1]?.body))).toEqual({ ...context, item: "Drill" });
  expect(result).not.toHaveProperty("credits_left_today");
  const shown = previewModel(context.place, result.shops);
  expect(shown.shops.filter(shop => !shop.ring)).toMatchObject([
    { id: "web_a", name: "Example …", state: "unreached", approx: true, preview: true },
  ]);
  // The unlocated ones are on the orbit, not on a street, and not left out.
  expect(shown.shops.filter(shop => shop.ring)).toHaveLength(result.shops.filter(shop => shop.unlocated || shop.lat === undefined).length);
  await startRealSearch({ ...body, shop_ids: ["web_b", "web_a"] });
  expect(JSON.parse(String(mock.mock.calls[1]![1]?.body))).toEqual({ ...body, shop_ids: ["web_b", "web_a"] });
});

test("real calls, referrals and skipped places share the map without inventing locations or calls", () => {
  const referral = { ...row, request_id: "second", shop_id: null, approx: true, lat: 18.455, status: "calling" as const, reached: false };
  const model = realModel({ ...search, calls: [row, referral, { ...row, request_id: "third", unlocated: true }],
    skipped: [...search.skipped, { ...row, reason: "Recent" }] })!;
  expect(model.active).toBe("second");
  // An unlocated shop is on the orbit round the town (frontend-14), with its thread like any other; never on a street.
  expect(model.shops.slice(0, 3).map(shop => [shop.state, !!shop.ring])).toEqual([["yes", false], ["dialing", false], ["yes", true]]);
  expect(model.orbit).toBeGreaterThan(0);
  expect(model.threads).toMatchObject([
    { kind: "call", from: null, to: row.request_id, state: "yes" },
    { kind: "referral", from: row.request_id, to: "second", approx: true },
    { kind: "call", from: null, to: "second", status: "dialing", approx: true },
    { kind: "call", from: null, to: "third", state: "yes" },
  ]);
  const other = { ...row, request_id: "other", shop_id: "osm-2" };
  const calls = [row, other, { ...referral, referred_from: row.request_id }];
  expect(realModel({ ...search, calls })!.threads.find(thread => thread.kind === "referral")?.from).toBe(row.request_id);
  expect(realModel({ ...search, calls: [{ ...row, unlocated: true }, referral] })!.threads).toHaveLength(3);
});

test("verdict and thread agree for live, over-budget and uncertain calls", () => {
  const check = (changes: Partial<SearchCall>, state: string, over = false) => {
    const model = realModel({ ...search, calls: [{ ...row, ...changes }] })!;
    for (const mark of [...model.shops, ...model.threads].filter(mark => !mark.id.startsWith("skip-"))) {
      expect(mark.state).toBe(state);
      expect(!!mark.over).toBe(over);
    }
  };
  check({ status: "connected" }, "connected");
  check({ status: "calling", reached: true }, "connected");
  check({ status: "failed", reached: false, has_item: "no" }, "unknown");
  check({ price_inr: null }, "unknown");
  check({ price_inr: 3001 }, "no", true);
  check({ has_item: "no" }, "no");
});
