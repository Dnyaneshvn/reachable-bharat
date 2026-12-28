import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { translator } from "@/lib/i18n/index.ts";
import { accessBody, accessToken, decideAccess, readAccess, waitingAccess } from "@/lib/live/access.ts";
import { keptInvite } from "@/lib/live/invites.ts";
import { AccessForm } from "@/views/app/AccessForm.tsx";

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
  vi.stubGlobal("fetch", fetchMock.mockReset());
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

test("access stays disabled until consent and omits blank notes", () => {
  const form = renderToStaticMarkup(createElement(AccessForm, { t: translator("en"), onClose() {} }));
  expect(form).toMatch(/type="submit" disabled=""/);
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
  vi.stubGlobal("localStorage", { getItem: saved.get.bind(saved), setItem: saved.set.bind(saved) });
  fetchMock.mockResolvedValueOnce(Response.json({ status: "approved", invite_token: "new-invite", per_day: 21 }))
    .mockResolvedValueOnce(Response.json({ on: true, per_day: 21 }));
  expect(await readAccess("demo", token, () => true)).toEqual({ status: "approved", limit: 21 });
  expect(fetchMock.mock.calls[0]![0]).toBe("https://api.example.test/api/access/demo");
  expect(new Headers(fetchMock.mock.calls[0]![1]?.headers).get("X-Request-Token")).toBe(token);
  expect(keptInvite()).toBe("new-invite");
});

test("owner sees only waiting rows without email and can grant either category or decline", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ requests: [
    { id: "a", name: "Asha", email: "private@example.test", status: "waiting" }, { id: "b", status: "approved" },
  ] }));
  const list = await waitingAccess("owner");
  expect(list).toHaveLength(1);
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
