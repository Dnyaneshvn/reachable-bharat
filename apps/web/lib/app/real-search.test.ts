import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { amount, MAX_REAL_BUDGET } from "./limits.ts";
import { rupees, translator } from "@/lib/i18n/index.ts";
import { previewModel, realModel } from "@/scene/real.ts";
import { answerRealSearch, previewShops, readRealSearch, searchBody, startRealSearch, type RealSearch, type SearchCall } from "@/lib/live/real-search.ts";
import { readDraft, readTestRecording, saveDraft, startSelf, type SearchQuestion } from "@/lib/live/real-search.ts";
import { TestPhone, testNumber, phoneError } from "@/views/app/TestPhone.tsx";
import { choices, ChooseShops, FartherLoader, SearchRecord } from "@/views/RealSearchView.tsx";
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

test("only a completed own-phone call offers playback with the private status key", async () => {
  const token = "status-secret";
  const self = { ...search, own_phone: true };
  const page = (data: RealSearch) => renderToStaticMarkup(createElement(SearchRecord, { search: data, token, t }));
  expect(page(self)).toContain("Play recording");
  expect(page(self)).not.toContain(token);
  expect(page(search)).not.toContain("Play recording");
  expect(page({ ...self, calls: [{ ...row, reached: false, status: "failed" }] })).not.toContain("Play recording");

  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
  const mock = vi.fn<typeof fetch>(async () => new Response("RIFF-test", { headers: { "content-type": "audio/wav" } }));
  vi.stubGlobal("fetch", mock);
  const wav = await readTestRecording(search.id, token, new AbortController().signal);
  expect(await wav.text()).toBe("RIFF-test");
  const [url, init] = mock.mock.calls[0]!;
  expect(url).toBe("https://api.example.test/api/real-search/rs_example/recording");
  expect(new Headers(init?.headers).get("X-Request-Token")).toBe(token);
  expect(init?.cache).toBe("no-store");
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
  expect(shown.shops).toMatchObject([
    { id: "web_a", name: "Example …", state: "unreached", approx: true, preview: true },
  ]);
  expect(shown.online.map(shop => shop.id)).toEqual(["web_b", "web_c"]);
  await startRealSearch({ ...body, shop_ids: ["web_b", "web_a"] });
  expect(JSON.parse(String(mock.mock.calls[1]![1]?.body))).toEqual({ ...body, shop_ids: ["web_b", "web_a"] });
});

test("real calls, referrals and skipped places share the map without inventing locations or calls", () => {
  const referral = { ...row, request_id: "second", shop_id: null, approx: true, lat: 18.455, status: "calling" as const, reached: false };
  const online = { ...row, request_id: "third", shop_id: "web_a", source: "web" as const, unlocated: true };
  const model = realModel({ ...search, calls: [row, referral, online],
    skipped: [...search.skipped, { ...row, reason: "Recent" }] })!;
  expect(model.active).toBe("second");
  expect(model.shops.slice(0, 2).map(shop => shop.id)).toEqual([row.request_id, "second"]);
  expect(model.shops.some(shop => shop.id === "third")).toBe(false);
  expect(model.online).toMatchObject([{ id: "third", state: "yes" }]);
  expect(model.threads).toMatchObject([
    { kind: "call", from: null, to: row.request_id, state: "yes" },
    { kind: "referral", from: row.request_id, to: "second", approx: true },
    { kind: "call", from: null, to: "second", status: "dialing", approx: true },
  ]);
  const other = { ...row, request_id: "other", shop_id: "osm-2" };
  const calls = [row, other, { ...referral, referred_from: row.request_id }];
  expect(realModel({ ...search, calls })!.threads.find(thread => thread.kind === "referral")?.from).toBe(row.request_id);
  const fromOnline = realModel({ ...search, calls: [online, referral] })!;
  expect(fromOnline.threads).toMatchObject([{ kind: "call", from: null, to: "second" }]);
  const toOnline = realModel({ ...search, calls: [row, { ...online, referred_from: row.request_id }] })!;
  expect(toOnline.threads).toMatchObject([{ kind: "call", from: null, to: row.request_id }]);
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

test("test call needs a full number, ownership and recording consent", () => {
  const html = renderToStaticMarkup(createElement(TestPhone, {
    draft: { ...context, item: "Drill" }, left: 1, close() {}, t,
  }));
  expect(html).toMatch(/<button[^>]*disabled[^>]*>Call my phone/);
  expect(html).toContain('type="tel"');
  expect(html.match(/type="checkbox"/g)).toHaveLength(2);
  const valid = "+91 90000 00001";
  expect(testNumber(valid, true, true)).toBe("9000000001");
  for (const ok of ["9000000001", "09000000001", "919000000001", "90000-00001"]) expect(testNumber(ok, true, true)).toBe("9000000001");
  expect(testNumber(valid, false, true)).toBeNull();
  expect(testNumber(valid, true, false)).toBeNull();
  for (const bad of ["", "900000000", "0000000000", "1000000000", "a90000000001"]) expect(testNumber(bad, true, true)).toBeNull();
});

test("only the self POST gets the phone and confirmations, the draft restores only search fields", async () => {
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => key === "reachable.invite" ? "invite" : saved.get(key),
    setItem: (key: string, value: string) => saved.set(key, value) });
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
  const mock = vi.fn<typeof fetch>(async () => Response.json({ id: "test" }, { status: 201 }));
  vi.stubGlobal("fetch", mock);
  const draft = { ...context, item: "Drill", budget_inr: 3000, place: { ...context.place, state: "Maharashtra" } };
  const body = { ...draft, consent: true, own_number: true, phone: "0000000000" } as const;
  await startSelf(body);
  expect(saved.size).toBe(0);
  const [url, init] = mock.mock.calls[0]!;
  expect(url).toBe("https://api.example.test/api/real-search/self");
  expect(new Headers(init?.headers).get("X-Reachable-Invite")).toBe("invite");
  expect(JSON.parse(String(init?.body))).toEqual(body);
  saveDraft(body);
  expect(saved.size).toBe(1);
  expect(JSON.parse([...saved.values()][0]!)).toEqual(draft);
  expect(readDraft()).toEqual(draft);
});

test("self errors use local copy, including hours, invite cap and the generic fallback", () => {
  for (const [code, text] of Object.entries({
    invalid_number: "That isn't a whole Indian mobile number.",
    other_number: "This invite already uses another number for test calls.",
    self_cap: "Two test calls a day. Try again tomorrow.",
    invite_cap: t("search.day"), shops_closed: t("search.closed"), unexpected: t("req.err.offline"),
  })) expect(t(phoneError(code))).toBe(text);
});

test("own phone results keep the transcript and return to real shops without other prompts or distances", () => {
  const html = render({ own_phone: true, deal: null, skipped: [] });
  for (const text of ["Test call to your phone", "Your phone", "What they said", "Try with real shops"]) expect(html).toContain(text);
  for (const text of ["Search again", "/try?", "Example Tools", " km"]) expect(html).not.toContain(text);
});

test("only finished searches without a match offer the shopkeeper link", () => {
  expect(render({ status: "stopped", deal: null, reason: "none_farther" })).toContain("/try?item=Drill");
  expect(render({ deal: null, calls: [{ ...row, status: "failed", reached: false }] })).toContain(t("search.try"));
  expect(render({ status: "calling", deal: null })).not.toContain("/try?");
  expect(render({})).not.toContain("/try?");
});

test("farther loader names the place and choose starts with all shops ticked", () => {
  const place = { ...context.place, name: "Katraj" };
  const loader = renderToStaticMarkup(createElement(FartherLoader, { place: place.name, t }));
  expect(loader).toContain('role="status"');
  expect(loader).toContain("Looking for shops around Katraj");
  const question: SearchQuestion = { proposal_id: "choose", message: "", place, kind: "choose",
    shops: [{ id: "z", name: "Tools", source: "osm" }, { id: "a", name: "Parts", source: "web", unlocated: true }] };
  const html = renderToStaticMarkup(createElement(ChooseShops, { question, send() {}, t }));
  expect(html.match(/checked=""/g)).toHaveLength(2);
  expect(html).toContain("Shops around Katraj");
  expect(html).toContain("Call these");
  expect(html).toContain("Stop here");
});

test("choosing sends only selected ids in server order and declining sends no ids", async () => {
  const shops = ["z", "x", "a"].map(id => ({ id, name: id, source: "osm" as const }));
  const question: SearchQuestion = { proposal_id: "choose", kind: "choose", message: "", shops };
  expect(choices(question, new Set(["z", "a", "x"])).call).toBeNull();
  const { call, stop } = choices(question, new Set(["x"]));
  const mock = vi.fn<typeof fetch>(async () => Response.json(search));
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
  vi.stubGlobal("fetch", mock);
  await answerRealSearch(search.id, "token", call!);
  await answerRealSearch(search.id, "token", stop);
  expect(mock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
    { proposal_id: "choose", accepted: true, shop_ids: ["z", "a"] },
    { proposal_id: "choose", accepted: false },
  ]);
});

test.each(["invite_cap", "daily_cap"])("stopped %s offers an explicit demo with no private fields in the link", reason => {
  const html = render({ reason, status: "stopped", deal: null });
  expect(html).toContain(t(reason === "daily_cap" ? "unified.shared" : "search.day"));
  expect(html).toContain(t("unified.same"));
  expect(html).toContain('href="/app?again=1&amp;fallback=' + reason + '"');
  expect(html).not.toContain("/try?");
  expect(html).not.toContain(t("unified.addressCap"));
});

test("repeating a real search keeps the buyer's demo options out of the real request", async () => {
  const { repeatSearch } = await import("@/lib/live/real-search.ts");
  let saved = "";
  vi.stubGlobal("localStorage", { getItem: () => saved, setItem: (_key: string, raw: string) => { saved = raw; } });
  const draft = { ...context, item: search.item, budget_inr: 3000 };
  saveDraft(draft, { km: 10, by: "tomorrow" });
  repeatSearch(search);
  const restored = readDraft()!;
  expect(restored.demo).toEqual({ km: 10, by: "tomorrow" });
  expect(searchBody(restored.item, "3000", true, restored)).toEqual({ ...draft, consent: true });
});

test("plain and grouped budgets retain all eight digits in the label and call request", async () => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
  const mock = vi.fn<typeof fetch>(async () => Response.json(search));
  vi.stubGlobal("fetch", mock);
  for (const input of ["10000000", "1,00,00,000", "१,००,००,०००"]) {
    const price = amount(input)!;
    expect(price).toBe(MAX_REAL_BUDGET);
    expect(rupees(price)).toBe("₹1,00,00,000");
    const body = searchBody("Drill", String(price), true, context)!;
    await startRealSearch({ ...body, shop_ids: ["osm-n1"] });
    expect(JSON.parse(String(mock.mock.lastCall?.[1]?.body)).budget_inr).toBe(10_000_000);
  }
  expect(searchBody("Drill", String(amount("1,00,00,001")), true, context)).toBeNull();
});
