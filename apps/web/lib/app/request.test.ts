/** Asking for a real call, its status, and the owner's page (prompts/frontend-12-request.md). The backend is a fake fetch. */
import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { translator } from "@/lib/i18n/index.ts";
import { reduceAll, type RunEvent } from "@reachable/run";
import { ApiProblem } from "@/lib/live/api.ts";
import { answerRequest, approve, askForCall, decline, requestStatus, tokenOf, waitingList, type Referral, type RequestStatus } from "@/lib/live/requests.ts";
import { ReferralCard } from "@/views/app/Referral.tsx";
import { RunPage } from "@/views/app/RunPage.tsx";
import { RealShops } from "@/views/app/Ask.tsx";
import { SentNote, ShopRequest } from "@/views/app/ShopRequest.tsx";
import { Requests } from "@/views/OwnerView.tsx";
import { Request } from "@/views/RequestView.tsx";
import { readArea } from "./places.ts";
import { endOfRequest, requestBody, stepOf, whyWaiting } from "./request.ts";

const en = translator("en");
const mr = translator("mr");
const hi = translator("hi");
const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../../fixtures/api/anywhere/${name}.json`, import.meta.url), "utf8"));
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
/** Anything that looks like an Indian phone number, masked or not. */
const NUMBER = /\+91|\b\d{5}\s?\d{5}\b|•••/;

const TOKEN = "Tk_9f2c1a7e5b3d8c0e4a6b";
const asking = { item: "750 watt drill machine", budget: 3000, lang: "mr-IN", place: { label: "Katraj, Pune", lat: 18.448, lng: 73.858, state: "Maharashtra" } };
const form = { name: "Asha", email: "asha@example.com", item: "750 watt drill machine", budget: "3000", tick: false };
const ctx = { shop_osm_id: "osm-n101", place: asking.place, lang: "mr-IN" };

let sent: { url: string; init: RequestInit }[] = [];
const answer = (body: unknown, status = 200) => vi.fn(async (url: string, init: RequestInit = {}) => {
  sent.push({ url, init });
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
});
beforeEach(() => {
  sent = [];
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("nothing is sent without the tick, and the shop's number is never part of the request", async () => {
  expect(requestBody(form, ctx)).toBeNull();
  const ticked = requestBody({ ...form, tick: true }, ctx)!;
  expect(ticked).toEqual({ name: "Asha", email: "asha@example.com", item: "750 watt drill machine", budget_inr: 3000, place: asking.place, shop_osm_id: "osm-n101", consent: true, lang: "mr-IN" });
  expect(Object.keys(ticked)).not.toContain("phone");
  // The form opens unticked, so its button is off; the item and budget come from the search box.
  const out = html(createElement(ShopRequest, { shop: "Shinde Hardware", osmId: "osm-n101", asking, onClose() {}, t: en }));
  expect(out).toMatch(/<button[^>]*type="submit"[^>]*disabled=""[^>]*>Send request<\/button>/);
  expect(out).toContain('value="750 watt drill machine"');
  expect(out).toContain('value="3000"');
  expect(text(out)).toContain("The shop will hear an AI assistant, and the call is recorded.");
  expect(out).not.toMatch(/<input[^>]*type="checkbox"[^>]*checked/);

  globalThis.fetch = answer({ id: "req_x", status: "waiting", message: "We'll call when this shop has agreed to be called.", status_url: `/request/req_x#t=${TOKEN}`, token: TOKEN }, 201) as unknown as typeof fetch;
  await askForCall(ticked);
  expect(sent).toHaveLength(1);
  expect(JSON.parse(String(sent[0]!.init.body))).toMatchObject({ consent: true, shop_osm_id: "osm-n101" });
});

test("after sending: the status link with Copy, and plainly when the shop hasn't agreed to be called", () => {
  const link = `/request/req_x#t=${TOKEN}`;
  const notAgreed = text(html(createElement(SentNote, { sent: { message: "We'll call when this shop has agreed to be called.", status_url: link }, t: en })));
  expect(notAgreed).toContain("Request sent. We call once the owner approves it.");
  expect(notAgreed).toContain("This shop hasn't agreed to be called yet. We'll call only once it has.");
  expect(notAgreed).toContain(link);
  expect(notAgreed).toContain("Copy");
  const fine = text(html(createElement(SentNote, { sent: { message: "Waiting for the owner to approve the call.", status_url: link }, t: mr })));
  expect(fine).toContain("विनंती पाठवली.");
  expect(fine).not.toContain("संमती");
  expect(whyWaiting("OpenStreetMap has no phone number for this shop, so we can't call it.")).toBe("req.why.number");
});

test("the status token is read from the fragment and sent in a header, never in a URL query", async () => {
  expect(tokenOf(`#t=${TOKEN}`)).toBe(TOKEN);
  expect(tokenOf("#t=short")).toBeNull();
  expect(tokenOf("")).toBeNull();
  globalThis.fetch = answer({ id: "req_x", status: "waiting" }) as unknown as typeof fetch;
  await requestStatus("req_x", TOKEN);
  const { url, init } = sent[0]!;
  expect(url).toBe("https://api.example.test/api/requests/req_x");
  expect(url).not.toContain(TOKEN);
  expect(new Headers(init.headers).get("x-request-token")).toBe(TOKEN);
});

test("the owner key goes in the Authorization header only, never in a URL", async () => {
  const KEY = "owner-key-5b0d2e";
  globalThis.fetch = answer({ requests: [] }) as unknown as typeof fetch;
  await waitingList(KEY);
  await approve(KEY, "req_x").catch(() => {});
  await decline(KEY, "req_x").catch(() => {});
  expect(sent.map((s) => s.url)).toEqual([
    "https://api.example.test/api/owner/requests",
    "https://api.example.test/api/owner/requests/req_x/approve",
    "https://api.example.test/api/owner/requests/req_x/decline",
  ]);
  for (const { url, init } of sent) {
    expect(url).not.toContain(KEY);
    expect(new Headers(init.headers).get("authorization")).toBe(`Bearer ${KEY}`);
  }
  // The page keeps it in sessionStorage, by this name, and nowhere else.
  const page = readFileSync(new URL("../../views/OwnerView.tsx", import.meta.url), "utf8");
  expect(page).not.toMatch(/localStorage|searchParams|location\.(search|href)\s*=|router\.push/);
});

test("no shop number is ever shown: the owner's list, the Real shops list, and the status page", async () => {
  const raw = { requests: [{
    id: "req_x", created_at: "2026-12-28T05:30:00Z", status: "waiting", name: "Asha", item: "750 watt drill machine", budget_inr: 3000,
    place: "Katraj, Pune", language: "mr-IN", run_id: null, source: "buyer", referred_from: null, message: "Waiting for the owner to approve the call.",
    shop: { osm_id: "osm-n101", name: "Shinde Hardware", address: "Satara Road, Katraj", phone_masked: "+91 98••• ••210" }, callable: true,
  }] };
  globalThis.fetch = answer(raw) as unknown as typeof fetch;
  const list = await waitingList("k");
  expect(JSON.stringify(list)).not.toContain("phone");
  const owner = html(createElement(Requests, { list, busy: null, onAct() {}, t: en }));
  expect(owner).not.toMatch(NUMBER);
  expect(text(owner)).toContain("Shinde Hardware, Satara Road, Katraj");
  expect(text(owner)).toContain("Approve and call");
  // A Real-shops answer with a phone in it: dropped on reading, never drawn.
  const area = fixture("area-sarasvatipuram") as { real: { shops: Record<string, unknown>[] } };
  area.real.shops[0]!.phone = "+91 98765 43210";
  const shops = readArea(area)!.real;
  expect(JSON.stringify(shops)).not.toContain("98765");
  const real = html(createElement(RealShops, { shops, place: "Sarasvatipuram", asking, t: en }));
  expect(real).not.toMatch(NUMBER);
  const done: RequestStatus = {
    id: "req_x", status: "done", message: "The call is over.", created_at: "2026-12-28T05:30:00Z", expires_at: "2027-01-04T05:30:00Z",
    item: "750 watt drill machine", budget_inr: 3000, place: "Katraj, Pune", shop: { name: "Shinde Hardware", address: "Satara Road, Katraj" }, language: "mr-IN",
    result: { line: "Shinde Hardware has it for ₹2,650.", lang: "mr-IN", has_item: "yes", price_inr: 2650, reached: true, transcript: [{ speaker: "agent", text: "नमस्कार, मी एक AI सहाय्यक आहे. हा कॉल रेकॉर्ड होत आहे." }, { speaker: "shop", text: "हो, आहे. ₹2,650." }] },
  };
  const page = html(createElement(Request, { found: done, t: en }));
  expect(page).not.toMatch(NUMBER);
  expect(page).toMatch(/data-end="found"/);
});

test("the status page in plain words: each step, over the limit never found, and not reached isn't a no", () => {
  const base: RequestStatus = {
    id: "req_x", status: "waiting", message: "We'll call when this shop has agreed to be called.", created_at: "2026-12-28T05:30:00Z", expires_at: "2027-01-04T05:30:00Z",
    item: "750 watt drill machine", budget_inr: 2500, place: "Katraj, Pune", shop: { name: "Shinde Hardware", address: null }, language: "mr-IN",
  };
  const waiting = text(html(createElement(Request, { found: base, t: en })));
  expect(waiting).toContain("Waiting Approved Calling Done");
  expect(waiting).toContain("This shop hasn't agreed to be called yet.");
  expect(html(createElement(Request, { found: base, t: en }))).toMatch(/<li data-at="now" aria-current="true">Waiting/);
  expect(text(html(createElement(Request, { found: { ...base, status: "declined", message: "" }, t: hi })))).toContain("मालिक ने मना किया");
  expect(stepOf("calling")).toEqual({ reached: 2, end: null });
  const over = { ...base, status: "done" as const, result: { line: "…", lang: "en-IN", has_item: "yes" as const, price_inr: 2650, reached: true, transcript: [] } };
  expect(endOfRequest(over)).toBe("over");
  expect(html(createElement(Request, { found: over, t: en }))).toMatch(/data-end="over"/);
  expect(text(html(createElement(Request, { found: over, t: en })))).toContain("They have it, but for more than your ₹2,500.");
  const unreached = { ...base, status: "failed" as const, result: { ...over.result, reached: false, has_item: "unknown" as const, price_inr: null } };
  expect(endOfRequest(unreached)).toBe("unreached");
  expect(text(html(createElement(Request, { found: unreached, t: en })))).toContain("That isn't a no");
});

test("the owner page is linked from nowhere and kept out of search engines", () => {
  const page = readFileSync(new URL("../../app/owner/page.tsx", import.meta.url), "utf8");
  expect(page).toMatch(/robots:\s*\{\s*index:\s*false/);
  const status = readFileSync(new URL("../../app/request/[id]/page.tsx", import.meta.url), "utf8");
  expect(status).toMatch(/robots:\s*\{\s*index:\s*false/);
  // No page or component points at it.
  const root = new URL("../../", import.meta.url);
  const files = ["app", "views", "components"].flatMap((dir) => (readdirSync(new URL(dir, root), { recursive: true }) as string[]).map((f) => `${dir}/${f}`)).filter((f) => /\.tsx?$/.test(f) && !f.startsWith("app/owner/") && !f.startsWith("views/OwnerView"));
  for (const f of files) expect(readFileSync(new URL(f, root), "utf8"), f).not.toMatch(/["'`]\/owner\b/);
});


const referral: Referral = {
  proposal_id: "prop-lead-1-r1", message: "डोंगरमाथा हार्डवेअर, कात्रज इथे फोन करू का?", message_en: "Call Dongarmatha Hardware, Katraj?",
  place: { name: "Katraj", lat: 18.448, lng: 73.858, approx: true }, heard: "कॅटरज", candidates: [{ name: "Katraj", lat: 18.448, lng: 73.858 }, { name: "Katraj Dairy", lat: 18.452, lng: 73.861 }],
};

test("the referral question: the backend's words, the place and how it was heard, and Yes / Not this place / No", () => {
  const card = (t: typeof en) => html(createElement(ReferralCard, { asked: referral, id: "req_x", token: TOKEN, lang: "mr-IN", onDone() {}, t }));
  const inMarathi = text(card(mr));
  expect(inMarathi).toContain("डोंगरमाथा हार्डवेअर, कात्रज इथे फोन करू का?");
  expect(inMarathi).toContain("Katraj");
  expect(inMarathi).toContain("“कॅटरज”");
  const inEnglish = text(card(en));
  // Another reader gets the backend's English, with its own words under it.
  expect(inEnglish).toContain("Call Dongarmatha Hardware, Katraj?");
  expect(inEnglish).toContain("डोंगरमाथा हार्डवेअर, कात्रज इथे फोन करू का?");
  expect(inEnglish).toMatch(/Yes, call them Not this place ✎ No/);
  expect(card(en)).not.toMatch(NUMBER);
  // Nowhere known to call: a yes has to say where first.
  const lost = html(createElement(ReferralCard, { asked: { ...referral, place: { name: "Pune", lat: 18.5, lng: 73.8, unlocated: true } }, id: "req_x", token: TOKEN, lang: "mr-IN", onDone() {}, t: en }));
  expect(lost).toMatch(/<button[^>]*disabled=""[^>]*>Yes, call them<\/button>/);
  expect(text(lost)).toContain("We don't know where it is yet.");
});

test("the referral answer goes to the request with the token in a header, and the backend's refusal is kept word for word", async () => {
  globalThis.fetch = answer({ accepted: true, request: { id: "req_y", status: "waiting", message: "We'll call when this shop has agreed to be called.", status_url: `/request/req_y#t=${TOKEN}`, token: TOKEN } }) as unknown as typeof fetch;
  const got = await answerRequest("req_x", TOKEN, { proposal_id: referral.proposal_id, accepted: true, choice: 1 });
  expect(got.request?.message).toBe("We'll call when this shop has agreed to be called.");
  const { url, init } = sent[0]!;
  expect(url).toBe("https://api.example.test/api/requests/req_x/answer");
  expect(init.method).toBe("POST");
  expect(new Headers(init.headers).get("x-request-token")).toBe(TOKEN);
  expect(JSON.parse(String(init.body))).toEqual({ proposal_id: "prop-lead-1-r1", accepted: true, choice: 1 });
  const said = "We don't know where Shinde Hardware is. Choose a place from the list, or type it.";
  globalThis.fetch = answer({ error: { code: "needs_place", message: said } }, 409) as unknown as typeof fetch;
  const refused = await answerRequest("req_x", TOKEN, { proposal_id: referral.proposal_id, accepted: true }).catch((e: unknown) => e);
  expect(refused).toBeInstanceOf(ApiProblem);
  expect(refused).toMatchObject({ code: "needs_place", said });
});

test("after the owner's call, the way on is Back to the list, not Search again", () => {
  const events = readFileSync(new URL("../../../../fixtures/runs/pune-budget.jsonl", import.meta.url), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as RunEvent);
  const state = reduceAll(events);
  const run = { state, clock: { now: () => Date.parse(state.ended!.at), speed: 1 }, playing: false, shown: { as: "original" as const, choose() {} }, begin() {}, begun: true, answer() {}, answering: false, recorded: null };
  const props = { run, stage: "result" as const, honest: { plan: "", live: "", result: "" }, onChange() {}, onAgain() {}, t: en };
  expect(text(html(createElement(RunPage, { ...props, again: en("owner.list") })))).toContain("Back to the list");
  expect(text(html(createElement(RunPage, { ...props, again: en("owner.list") })))).not.toContain("Search again");
  expect(text(html(createElement(RunPage, props)))).toContain("Search again");
});

test("join takes only the fragment, clears it, and sends the saved invite until forgotten", async () => {
  const { join, joinToken, keptInvite, forgetInvite } = await import("@/lib/live/invites.ts");
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
    removeItem: (key: string) => saved.delete(key),
  });
  const address = { pathname: "/join", search: "?i=ignored", hash: "" };
  vi.stubGlobal("location", address);
  const replaceState = vi.fn();
  vi.stubGlobal("history", { state: {}, replaceState });
  expect(joinToken()).toBeNull();
  address.search = "?lang=mr";
  address.hash = "#i=sample_invite";
  vi.stubGlobal("fetch", answer({ on: true, per_day: 5, left_today: 3 }));
  await join(joinToken());
  expect(replaceState).toHaveBeenCalledWith({}, "", "/join?lang=mr");
  expect(keptInvite()).toBe("sample_invite");
  expect(sent[0]!.url).toBe("https://api.example.test/api/invites/me");
  const buyer = { ...form, email: "", tick: true };
  expect(requestBody(buyer, ctx)).toBeNull();
  expect(requestBody({ ...buyer, tick: false }, ctx, true)).toBeNull();
  const body = requestBody(buyer, ctx, true)!;
  expect(body).not.toHaveProperty("email");
  await askForCall(body);
  await answerRequest("req_x", TOKEN, { proposal_id: "lead", accepted: true });
  for (const request of sent) {
    expect(new Headers(request.init.headers).get("x-reachable-invite")).toBe("sample_invite");
    expect(request.url).not.toContain("sample_invite");
  }
  expect(new Headers(sent[2]!.init.headers).get("x-request-token")).toBe(TOKEN);
  forgetInvite();
  expect(keptInvite()).toBeNull();
  await askForCall({ ...body, email: form.email });
  expect(new Headers(sent[3]!.init.headers).has("x-reachable-invite")).toBe(false);
  vi.stubGlobal("fetch", answer({ on: false }));
  expect(await join("disabled")).toBeNull();
  expect(keptInvite()).toBeNull();
});

test("only creation returns a link, and owner actions use the owner header", async () => {
  const { createInvite, listInvites, switchOff, stopShop } = await import("@/lib/live/requests.ts");
  const spec = { label: "Review team", kind: "reviewers" as const, per_day: 5 };
  vi.stubGlobal("fetch", answer({ id: "inv_x", link: "/join#i=once" }, 201));
  expect((await createInvite("owner", spec)).link).toBe("/join#i=once");
  expect(JSON.parse(String(sent[0]!.init.body))).toEqual(spec);
  vi.stubGlobal("fetch", answer({ invites: [{ id: "inv_x", ...spec, on: true, calls_today: 0, last_used_at: null }] }));
  expect(JSON.stringify(await listInvites("owner"))).not.toContain("once");
  await switchOff("owner", "inv_x");
  await stopShop("owner", "req_x");
  expect(sent[2]!.url).toMatch(/invites\/inv_x\/off$/);
  expect(sent[3]!.url).toMatch(/owner\/stops$/);
  expect(JSON.parse(String(sent[3]!.init.body))).toEqual({ request_id: "req_x" });
  for (const request of sent) expect(new Headers(request.init.headers).get("authorization")).toBe("Bearer owner");
});

test("invited form keeps consent, skips email, and preserves a waiting reason", () => {
  const invite = { label: "Test", kind: "person" as const, per_day: 5, left_today: 3, on: true };
  const out = html(createElement(ShopRequest, { shop: "Shinde", osmId: "osm-n101", asking: { ...asking, invite }, onClose() {}, t: en }));
  expect(out).not.toContain('type="email"');
  expect(out).toContain('type="checkbox"');
  expect(text(out)).toContain("Call now");
  const message = "This shop was called this week.";
  const sent = { message, status_url: "/request/req_x#t=example" };
  expect(text(html(createElement(SentNote, { sent, t: mr })))).toContain(message);
});

test("a revoked invite is forgotten, while a late check cannot overwrite a newer choice", async () => {
  const { INVITE_KEY, checkInvite, join, keptInvite } = await import("@/lib/live/invites.ts");
  const saved = new Map([[INVITE_KEY, "first"]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
    removeItem: (key: string) => saved.delete(key),
  });
  vi.stubGlobal("fetch", answer({ on: false }));
  expect(await checkInvite("first")).toBeNull();
  expect(keptInvite()).toBeNull();
  vi.stubGlobal("fetch", answer({ on: true, per_day: 5, left_today: 3 }));
  await join("second");
  await join("first", () => false);
  expect(keptInvite()).toBe("second");
  vi.stubGlobal("fetch", answer({ error: { code: "not_found" } }, 404));
  expect(await checkInvite("first")).toBeNull();
  expect(keptInvite()).toBe("second");
  expect(await checkInvite("second")).toBeNull();
  expect(keptInvite()).toBeNull();
});

test("the owner can decline a blocked request but cannot approve it", async () => {
  vi.stubGlobal("fetch", answer({ requests: [{
    id: "req_x", created_at: "2026-12-28T05:30:00Z", status: "waiting", item: "Drill", budget_inr: null,
    invite_label: "Review team", message: "This shop asked not to be called.", callable: false,
    shop: { osm_id: "osm-n101", name: "Shinde Hardware", address: null, phone_masked: "+91 90••• ••001" },
  }] }));
  const list = await waitingList("owner");
  const page = text(html(createElement(Requests, { list, busy: null, onAct() {}, onStop() {}, t: en })));
  expect(page).toContain("Review team");
  expect(page).toContain("This shop asked not to be called.");
  expect(page).toContain(en("owner.decline"));
  expect(page).not.toContain(en("owner.approve"));
});
