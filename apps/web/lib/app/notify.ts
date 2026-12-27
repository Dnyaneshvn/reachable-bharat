"use client";

/**
 * Telling the buyer, when they have left the tab, that the search wants them: a question it waits on, or its result.
 * The page's own Notification API only: no service worker, no push server. Where that can't work, the tab's title says it.
 */
import { openProposal, openQuestion, type RunState } from "@reachable/run";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { rupees, shopName, type Translate } from "@/lib/i18n/index.ts";
import { question } from "@/lib/run/ask.ts";
import { endedLine } from "./ended.ts";

/** What the search wants the buyer for, in the words the page uses. */
export interface Notice {
  /** A new key is a new thing to tell. Kept in memory only. */
  key: string;
  kind: "question" | "found" | "none" | "stopped";
  title: string;
  body: string;
  /** The tab's title until the tab is seen. */
  tab: string;
}

/** The result, or the question the search waits on. Null while it simply goes on. Pure. */
export function noticeOf(state: RunState, t: Translate): Notice | null {
  const ended = endedLine(state, t);
  const tab = (word: string) => `${word} · ${t("brand")}`;
  if (ended) {
    const { kind, parts, lead, price, km, time } = ended;
    if (kind === "found" && lead) {
      const shop = shopName(lead.shop, t.lang);
      return {
        key: "end", kind, tab: tab(t("list.found")),
        title: price === undefined ? t("notify.found.plain", { shop }) : t("notify.found", { shop, price: rupees(price) }),
        body: [km, time].filter(Boolean).join(" · "),
      };
    }
    // Not found within the limit is said as that, never as found: the shops that have it for more are told after.
    const [head = "", ...rest] = parts;
    const budget = state.brief?.budget_inr;
    const over = kind === "none" && ended.over && budget !== undefined ? t.count("app.none.over", ended.over, { price: rupees(budget) }) : "";
    return {
      key: "end", kind: kind === "stopped" ? "stopped" : "none", tab: tab(t(kind === "stopped" ? "list.stopped" : "list.none")),
      title: head, body: [over, rest.join(" · ")].filter(Boolean).join(" "),
    };
  }
  const asked = openQuestion(state);
  if (asked) return { key: `q:${asked.question_id}`, kind: "question", title: t("notify.question"), body: asked.text, tab: tab(t("notify.tab.question")) };
  const open = openProposal(state);
  if (open) return { key: `p:${open.proposal_id}`, kind: "question", title: t("notify.question"), body: question(state, open, t.lang).mine, tab: tab(t("notify.tab.question")) };
  return null;
}

interface Shown { onclick: (() => void) | null; close(): void }
interface NotificationApi {
  readonly permission: "default" | "granted" | "denied";
  requestPermission(): Promise<"default" | "granted" | "denied">;
  new (title: string, options: { body: string; tag: string; lang: string }): Shown;
}

/** What the page needs from the browser, so it can be tested without one. */
export interface Env {
  /** Absent where a page can't show one: iPhone Safari outside the Home Screen, Android, an insecure page. */
  Notification: NotificationApi | null;
  doc: Pick<Document, "hidden" | "title" | "addEventListener" | "removeEventListener">;
  store: Pick<Storage, "getItem" | "setItem"> | null;
  focus(): void;
}

const KEY = "reachable.notify";

/** "ask": the button. "on": we'll tell you. "none": no button, the tab title only. */
export type Tell = "ask" | "on" | "none";

export function tellOf(env: Env): Tell {
  const api = env.Notification;
  if (!api || api.permission === "denied") return "none";
  let kept: string | null = null;
  try { kept = env.store?.getItem(KEY) ?? null; } catch { /* blocked storage: asked again next time */ }
  if (kept === "off") return "none";
  return kept === "on" && api.permission === "granted" ? "on" : "ask";
}

/** Asks the browser, only from the button's press. The answer is kept, so the next search doesn't ask again. */
export async function askTell(env: Env): Promise<Tell> {
  const api = env.Notification;
  if (!api) return "none";
  let answer: "default" | "granted" | "denied" = "denied";
  try { answer = await api.requestPermission(); } catch { /* an old browser that wants a callback: no notifications there */ }
  try { env.store?.setItem(KEY, answer === "granted" ? "on" : "off"); } catch { /* lasts until the tab closes */ }
  return answer === "granted" ? "on" : "none";
}

/**
 * Watches what the search wants and tells it once, only to a buyer who isn't looking: no notification while the tab is
 * visible, and none for a replay. The tab's title changes either way and comes back when the tab is seen.
 */
export function watcher(env: Env, onShow: (notice: Notice) => void) {
  let last: string | null = null;
  let saved: string | null = null;
  let shown: Shown | null = null;
  const seen = () => {
    if (env.doc.hidden || saved === null) return;
    env.doc.title = saved;
    saved = null;
    shown?.close();
    shown = null;
  };
  env.doc.addEventListener("visibilitychange", seen);
  return {
    see(notice: Notice | null, live: boolean, lang: string) {
      const key = notice?.key ?? null;
      if (key === last) return;
      last = key;
      if (!notice || !live || !env.doc.hidden) return;
      if (saved === null) saved = env.doc.title;
      env.doc.title = notice.tab;
      const api = env.Notification;
      if (!api || tellOf(env) !== "on") return;
      shown?.close();
      try {
        const one = new api(notice.title, { body: notice.body, tag: "reachable", lang });
        one.onclick = () => {
          env.focus();
          one.close();
          onShow(notice);
        };
        shown = one;
      } catch { /* a browser that only shows them from a service worker: the tab title says it */ }
    },
    stop() {
      env.doc.removeEventListener("visibilitychange", seen);
    },
  };
}

/** The browser this page runs in. */
export function browserEnv(): Env {
  const api = typeof Notification === "undefined" || !isSecureContext ? null : (Notification as unknown as NotificationApi);
  // Android Chrome has the API but throws on `new Notification`: only a service worker may show one there.
  const android = /Android/i.test(navigator.userAgent);
  let store: Env["store"] = null;
  try { store = localStorage; } catch { /* blocked */ }
  return { Notification: android ? null : api, doc: document, store, focus: () => window.focus() };
}

const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};

/** The button's state, and its press. */
export function useTell(): [Tell, () => void] {
  const tell = useSyncExternalStore(subscribe, () => tellOf(browserEnv()), () => "none" as const);
  const ask = () => {
    void askTell(browserEnv()).then(() => { for (const f of listeners) f(); });
  };
  return [tell, ask];
}

/** Tells the buyer what the search wants while they are away. `live` is false for a replay. */
export function useNotice(state: RunState, live: boolean, t: Translate, onShow: (notice: Notice) => void) {
  const watch = useRef<ReturnType<typeof watcher> | null>(null);
  const show = useRef(onShow);
  useEffect(() => { show.current = onShow; });
  useEffect(() => {
    const w = watcher(browserEnv(), (n) => show.current(n));
    watch.current = w;
    return () => {
      w.stop();
      watch.current = null;
    };
  }, []);
  useEffect(() => {
    watch.current?.see(live ? noticeOf(state, t) : null, live, t.lang);
  }, [state, live, t]);
}
