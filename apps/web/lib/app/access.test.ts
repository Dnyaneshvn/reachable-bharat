import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { translator } from "@/lib/i18n/index.ts";
import { accessBody, accessToken, decideAccess, inviteMessage, readAccess, recoverAccess, rememberAccess, ownerAccess } from "@/lib/live/access.ts";
import { keptInvite } from "@/lib/live/invites.ts";
import { orbitFrame } from "@/scene/waitlist.ts";
import { JoinedNote } from "@/views/WaitlistView.tsx";
import { AccessForm } from "@/views/app/AccessForm.tsx";

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
  vi.stubGlobal("fetch", fetchMock.mockReset());
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

test("access stays disabled until consent and omits blank notes", () => {
  const form = renderToStaticMarkup(createElement(AccessForm, { t: translator("en"), onJoined() {} }));
  expect(form).toMatch(/type="submit" disabled=""/);
  expect(accessBody("Asha", "", "", true)).toBeNull();
  expect(accessBody("Asha", "a@example.test", "", false)).toBeNull();
  expect(accessBody("Asha", "a@example.test", "", true)).toEqual({ name: "Asha", email: "a@example.test", consent: true });
});

test("access clears the fragment, ignores query tokens and keeps the verified invite on approval", async () => {
  const token = "access_test_token_123";
  const location = { pathname: "/access/demo", search: "?t=" + token, hash: "" };
  vi.stubGlobal("location", location);
  expect(accessToken()).toBeNull();
  location.search = "";
  location.hash = "#t=" + token;
  const replaceState = vi.fn();
  vi.stubGlobal("history", { replaceState, state: {} });
  expect(accessToken()).toBe(token);
  expect(replaceState).toHaveBeenCalledWith({}, "", "/access/demo");
  const saved = new Map();
  vi.stubGlobal("localStorage", { getItem: (key: string) => saved.get(key) ?? null, setItem: saved.set.bind(saved) });
  fetchMock.mockResolvedValueOnce(Response.json({ status: "approved", invite_token: "new-invite", per_day: 21 }))
    .mockResolvedValueOnce(Response.json({ on: true, per_day: 21 }));
  expect(await readAccess("demo", token, () => true)).toEqual({ status: "approved", limit: 21 });
  expect(fetchMock.mock.calls[0]![0]).toBe("https://api.example.test/api/access/demo");
  expect(new Headers(fetchMock.mock.calls[0]![1]?.headers).get("X-Request-Token")).toBe(token);
  expect(keptInvite()).toBe("new-invite");
});

test("owner sees waiting and approved rows without email and can grant either category or decline", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ requests: [
    { id: "a", name: "Asha", email: "private@example.test", status: "waiting" }, { id: "b", status: "approved" },
  ] }));
  const list = await ownerAccess("owner");
  expect(list).toHaveLength(2);
  expect(list[0]).not.toHaveProperty("email");
  for (const category of ["tester", "real_search", null] as const) {
    fetchMock.mockResolvedValueOnce(Response.json({ ok: true }));
    await decideAccess("owner", "a", category);
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(url).toBe("https://api.example.test/api/owner/access/a/" + (category ? "approve" : "decline"));
    expect(JSON.parse(String(init?.body))).toEqual(category ? { category } : {});
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer owner");
  }
});

test("no invented position, and both shares link only to the public waitlist", () => {
  const render = (position?: number) => renderToStaticMarkup(createElement(JoinedNote, {
    joined: { position, place: "", status_url: "/access/demo#t=private", saved: true }, t: translator("en"),
  }));
  expect(render()).not.toMatch(/ #\d+/);
  expect(render(0)).not.toContain("#0");
  expect(render(7)).toContain("#7");
  const links = [...render().matchAll(/href="(https:[^"]+)"/g)];
  expect(links).toHaveLength(2);
  for (const [, url] of links) {
    expect(new URL(url!).searchParams.get("text")).toBe("Reachable phones local shops for you, in their language. Join the waitlist: https://reachable-bharat.vercel.app/waitlist");
  }
});

test("personal invite message includes the full HTTPS link and the granted daily limit", () => {
  expect(inviteMessage({ name: "Asha", email: "private@example.test", invite_link: "/join#i=secret",
    kind: "person", per_day: 5, status: "approved" })).toBe(
    "Hi Asha, you're in! Here's your Reachable invite: https://reachable-bharat.vercel.app/join#i=secret. It gives you 5 real calls a day. — Dnyanesh");
});

test.each(["approved", "declined"])("device backup retains a waiting entry, then forgets it when %s", async status => {
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => saved.get(key) ?? null, setItem: saved.set.bind(saved), removeItem: saved.delete.bind(saved) });
  rememberAccess({ id: "acc_demo", token: "private-status-token" });
  fetchMock.mockResolvedValueOnce(Response.json({ status: "waiting" }))
    .mockResolvedValueOnce(Response.json({ status, invite_token: "approved-invite" }))
    .mockResolvedValueOnce(Response.json({ on: true, per_day: 5 }));
  await recoverAccess();
  expect(saved.size).toBe(1);
  expect((await recoverAccess())?.status).toBe(status);
  expect(new Headers(fetchMock.mock.calls[0]![1]?.headers).get("X-Request-Token")).toBe("private-status-token");
  expect(keptInvite()).toBe(status === "approved" ? "approved-invite" : null);
  expect(saved.has("reachable.waitlist")).toBe(false);
  expect(await recoverAccess()).toBeUndefined();
  expect(fetchMock).toHaveBeenCalledTimes(status === "approved" ? 3 : 2);
});

test("reduced motion holds both globe and arc still, and the camera never descends", () => {
  for (const phone of [true, false]) {
    const still = orbitFrame(0, phone, true);
    expect(orbitFrame(24, phone, true)).toEqual(still);
    const moving = orbitFrame(24, phone, false);
    expect(moving.pose.yaw).not.toEqual(still.pose.yaw);
    expect(moving.pose.distance).toBe(still.pose.distance);
  }
});

test("join shows the actual allowance and opens Real shops without putting the invite in the link", async () => {
  const { Welcome } = await import("@/views/JoinView.tsx");
  const t = translator("en");
  const render = (kind: "person" | "reviewers", per_day: number) => renderToStaticMarkup(createElement(Welcome, {
    invite: { kind, per_day, on: true, left_today: 3, label: "Private" }, t, forget() {},
  }));
  const person = render("person", 5);
  expect(person).toContain('href="/app"');
  expect(person).toContain("3 of 5 left today");
  expect(person).toContain(t("join.single"));
  expect(person).not.toContain("Sarvam");
  const reviewers = render("reviewers", 21);
  expect(reviewers).toContain("3 of 21 left today");
  expect(reviewers).toContain("thank you for trying it");
  expect(reviewers.match(/data-left="true"/g)).toHaveLength(3);
  expect(reviewers).not.toContain("Private");
});

test("a superseded invite check cannot clear the current browser credential", async () => {
  const { checkInvite } = await import("@/lib/live/invites.ts");
  const removeItem = vi.fn();
  vi.stubGlobal("localStorage", { getItem: () => "mock", removeItem });
  fetchMock.mockResolvedValueOnce(Response.json({ on: false }));
  expect(await checkInvite("mock", () => false)).toBeNull();
  expect(removeItem).not.toHaveBeenCalled();
});
