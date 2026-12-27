/** Telling the buyer when the search wants them (prompts/frontend-11-notify.md). A fake browser: no DOM here. */
import { readFileSync } from "node:fs";
import { reduceAll, type RunEvent } from "@reachable/run";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { translator } from "@/lib/i18n/index.ts";
import { TellLine } from "@/views/app/Tell.tsx";
import { askTell, noticeOf, tellOf, watcher, type Env } from "./notify.ts";

const en = translator("en");
const mr = translator("mr");
const events = readFileSync(new URL("../../../../fixtures/runs/pune-budget.jsonl", import.meta.url), "utf8")
  .split("\n").filter(Boolean).map((l) => JSON.parse(l) as RunEvent);
const budget = (inr: number) => events.map((e) => (e.type === "brief.set" ? ({ ...e, budget_inr: inr } as RunEvent) : e));
/** The run up to and including the first event of this type. */
const upTo = (type: RunEvent["type"]) => reduceAll(events.slice(0, events.findIndex((e) => e.type === type) + 1));

function fakeBrowser(permission: "default" | "granted" | "denied" = "default", answer: "granted" | "denied" | "default" = "granted") {
  const shown: { title: string; body: string; closed: boolean; onclick: (() => void) | null; close(): void }[] = [];
  const listeners = new Set<() => void>();
  const kept = new Map<string, string>();
  const requestPermission = vi.fn(async () => {
    api.permission = answer;
    return answer;
  });
  const api = {
    permission,
    requestPermission,
  } as { permission: "default" | "granted" | "denied"; requestPermission: typeof requestPermission };
  class Shown {
    onclick: (() => void) | null = null;
    closed = false;
    constructor(public title: string, options: { body: string }) {
      this.body = options.body;
      shown.push(this);
    }
    body: string;
    close() { this.closed = true; }
  }
  const doc = {
    hidden: false,
    title: "Find it · Reachable",
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  };
  const focus = vi.fn();
  const env = {
    Notification: Object.assign(Shown, api) as unknown as Env["Notification"],
    doc: doc as unknown as Env["doc"],
    store: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) },
    focus,
  } satisfies Env;
  Object.defineProperty(env.Notification, "permission", { get: () => api.permission });
  const look = (hidden: boolean) => {
    doc.hidden = hidden;
    for (const f of listeners) f();
  };
  return { env, doc, shown, requestPermission, kept, focus, look };
}

test("permission is asked only when the button is pressed, and the answer is kept for the next search", async () => {
  const b = fakeBrowser();
  // Looking at what to show asks nothing; neither does drawing the line with its button.
  expect(tellOf(b.env)).toBe("ask");
  const ask = vi.fn();
  const line = renderToStaticMarkup(createElement(TellLine, { tell: "ask", ask, t: en }));
  expect(line).toContain("Usually a few minutes, about 30 seconds a shop. You can leave this tab.");
  expect(line).toContain("Tell me when it’s done");
  expect(ask).not.toHaveBeenCalled();
  expect(b.requestPermission).not.toHaveBeenCalled();
  // The press asks, once.
  expect(await askTell(b.env)).toBe("on");
  expect(b.requestPermission).toHaveBeenCalledTimes(1);
  expect(tellOf(b.env)).toBe("on");
  expect(renderToStaticMarkup(createElement(TellLine, { tell: "on", ask, t: en }))).not.toContain("<button");
  expect(renderToStaticMarkup(createElement(TellLine, { tell: "on", ask, t: mr }))).toContain("आम्ही कळवू");

  // Said no, or closed the question: no button next time, and no asking again.
  const no = fakeBrowser("default", "default");
  expect(await askTell(no.env)).toBe("none");
  expect(tellOf(no.env)).toBe("none");
  expect(tellOf(fakeBrowser("denied").env)).toBe("none");
  // iPhone Safari outside the Home Screen, or Android: nothing that can't work. The time line stays.
  const none = { ...b.env, Notification: null };
  expect(tellOf(none)).toBe("none");
  const plain = renderToStaticMarkup(createElement(TellLine, { tell: "none", ask, t: en }));
  expect(plain).not.toContain("<button");
  expect(plain).toContain("You can leave this tab.");
});

test("a notification only when the tab is hidden, once each, and the tab title comes back when the tab is seen", async () => {
  const b = fakeBrowser();
  await askTell(b.env);
  const watch = watcher(b.env, () => {});
  const done = noticeOf(reduceAll(events), en);
  // Looking at the screen: it already shows it.
  watch.see(done, true, "en");
  expect(b.shown).toHaveLength(0);
  expect(b.doc.title).toBe("Find it · Reachable");

  // Away: told once, and the title says it until the tab is seen.
  const watch2 = watcher(b.env, () => {});
  b.doc.hidden = true;
  watch2.see(done, true, "en");
  watch2.see(done, true, "en");
  expect(b.shown).toHaveLength(1);
  expect(b.doc.title).toBe("Found · Reachable");
  b.look(false);
  expect(b.doc.title).toBe("Find it · Reachable");
  expect(b.shown[0]!.closed).toBe(true);
  watch.stop();
  watch2.stop();

  // Without permission the title still says it.
  const quiet = fakeBrowser();
  const w = watcher(quiet.env, () => {});
  quiet.doc.hidden = true;
  w.see(noticeOf(reduceAll(budget(2500)), en), true, "en");
  expect(quiet.shown).toHaveLength(0);
  expect(quiet.doc.title).toBe("Not found · Reachable");
});

test("the result in the notification: found within the limit, and over the limit never as found", () => {
  const found = noticeOf(reduceAll(budget(3000)), en)!;
  expect(found).toMatchObject({ kind: "found", title: "Dongarmatha Hardware has it, ₹2,650", tab: "Found · Reachable" });
  expect(found.body).toMatch(/km · 1 min 53 s$/);

  const over = noticeOf(reduceAll(budget(2500)), en)!;
  expect(over).toMatchObject({ kind: "none", title: "Not found within ₹2,500", tab: "Not found · Reachable" });
  expect(over.body).toBe("2 shops have it, but for more than ₹2,500. Calls: 3 · 1 min 53 s");
  expect(`${over.title} ${over.body}`).not.toMatch(/Found|has it,/);
  expect(noticeOf(reduceAll(budget(2500)), mr)!.title).toBe("₹2,500 च्या आत मिळाले नाही");

  const stopped = noticeOf(reduceAll(events.map((e) => (e.type === "run.ended" ? ({ ...e, reason: "stopped" } as RunEvent) : e))), en)!;
  expect(stopped).toMatchObject({ kind: "stopped", title: "Stopped", body: "Calls: 3 · 1 min 53 s", tab: "Stopped · Reachable" });
});

test("a question the search waits on is told, and its click brings the buyer to it", async () => {
  const asked = noticeOf(upTo("brief.question"), en)!;
  expect(asked).toMatchObject({ kind: "question", title: "Reachable has a question for you", tab: "Question · Reachable" });
  expect(asked.body).toBe(upTo("brief.question").questions[0]!.text);
  const farther = noticeOf(upTo("proposal.raised"), en)!;
  expect(farther.kind).toBe("question");
  expect(farther.body).toMatch(/Katraj/);
  expect(noticeOf(upTo("proposal.raised"), mr)!.title).toBe("रीचेबलला तुम्हाला एक प्रश्न विचारायचा आहे");
  // While the search simply goes on there is nothing to tell.
  expect(noticeOf(upTo("call.started"), en)).toBeNull();

  const b = fakeBrowser();
  await askTell(b.env);
  const onShow = vi.fn();
  const watch = watcher(b.env, onShow);
  b.doc.hidden = true;
  watch.see(farther, true, "en");
  expect(b.shown[0]).toMatchObject({ title: "Reachable has a question for you", body: farther.body });
  expect(b.doc.title).toBe("Question · Reachable");
  b.shown[0]!.onclick!();
  expect(b.focus).toHaveBeenCalled();
  expect(onShow).toHaveBeenCalledWith(farther);
  // Then the result, while still away: the title follows it.
  watch.see(noticeOf(reduceAll(events), en), true, "en");
  expect(b.doc.title).toBe("Found · Reachable");
  watch.stop();
});

test("replays never notify, and don't touch the title", async () => {
  const b = fakeBrowser();
  await askTell(b.env);
  const watch = watcher(b.env, () => {});
  b.doc.hidden = true;
  watch.see(noticeOf(upTo("proposal.raised"), en), false, "en");
  watch.see(noticeOf(reduceAll(events), en), false, "en");
  expect(b.shown).toHaveLength(0);
  expect(b.doc.title).toBe("Find it · Reachable");
  watch.stop();
});
