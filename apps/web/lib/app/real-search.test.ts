import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { translator } from "@/lib/i18n/index.ts";
import { answerRealSearch, readRealSearch, searchBody, startRealSearch, type RealSearch, type SearchCall } from "@/lib/live/real-search.ts";
import { SearchRecord } from "@/views/RealSearchView.tsx";
import { ReferralCard } from "@/views/app/Referral.tsx";

const t = translator("en");
const context = { place: { label: "Narhe", lat: 18.45, lng: 73.83 }, lang: "mr-IN" };
const row: SearchCall = {
  request_id: "req_test", shop: "Example Tools", road_km: 1, status: "done", reached: true, has_item: "yes",
  line: "We have it", price_inr: 3000, transcript: [{ speaker: "shop", text: "हो" }],
};
const search: RealSearch = {
  id: "rs_example", status: "done", item: "Drill", budget_inr: 3000, place: "Narhe", language: "mr-IN", limit: 7,
  calls: [row], skipped: [{ shop: "Other Tools", road_km: 1.1, reason: "Called this week." }],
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
  await startRealSearch(body);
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
  expect(render({ deal: null, calls: [{ ...row, status: "failed", reached: false, line: null, has_item: "unknown" }] })).toContain("Not reached");
  expect(render({ deal: null, status: "stopped", reason: "invite_cap" })).toContain("used all your real calls");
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
