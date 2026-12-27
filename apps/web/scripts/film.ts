/**
 * Films a saved search on /app with the sound of its calls, against a running server with this build.
 *
 *   node scripts/film.ts wide|square                 design/review/film-search-{16x9,1x1}.mp4 (needs ffmpeg)
 *   node scripts/film.ts listen                      design/review/app-listen.mp4: 20 s of a recording, as a visitor hears it
 *
 * The run is design/review/film-run.jsonl, and film-run/ has what `scripts/save_run.py --with-audio` wrote beside it (cues.json and
 * the calls). The captions' English is the run's own (`gloss_en`), or what gloss.json has for a turn. `FILM=<folder>` films another. Its cut.json may give the
 * films' `name` and `heard`, the turns to play. The others go by without sound, faster, and the picture says so. With `ask` the film
 * begins with somebody typing the request and answering the run's questions (an option's id, or their own words), played by `FILM=<folder> node scripts/stand-in.ts`.
 *
 * The page's clock runs slower than life while it is filmed, so that a slow laptop still gives 60 pictures a second. Then every
 * picture goes where the run's own clock says, and the calls' files go under it untouched. Voices are always at 1×. Only the waiting
 * between them is sped up, and says so. The sound is brought to -16 LUFS.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { RunEvent } from "@reachable/run";
import { chromium, type Page } from "playwright-core";
import { withVoices, type Cues } from "../lib/run/voices.ts";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const OUT = process.env.OUT ?? file("../../../design/review");
const FPS = 60;
/** How much slower than life the page runs while somebody speaks. */
const SLOW = Number(process.env.SLOW ?? 3);
const FAST = 4;
/** Through turns that aren't played, and down from the globe. */
const PAST = 8;
const DOWN = 2;
const LUFS = -16;
/** The way down, in ms, and how many seconds longer than the run the question stays, on a map that stands still. */
const FALL = 3400;
const READ = 1.6;
/** A recording the page knows. Its files are swapped for the film's on their way to the browser. */
const STAND_IN = "demo-referral";

const mode = process.argv[2] as "wide" | "square" | "listen";
// A page 1440 wide on a screen of 4/3: only a real scale gives the film every pixel. With an emulated one, Chrome films 1440.
const WIDE = { page: { viewport: null }, screen: ["--force-device-scale-factor=1.33333334", "--window-size=1440,897", "--hide-scrollbars"] };
const VIEW = { wide: WIDE, listen: WIDE, square: { page: { viewport: { width: 1080, height: 1080 } }, screen: [] } }[mode];
if (!VIEW) throw new Error("wide, square or listen?");
const SIZE = mode === "square" ? "1080:1080" : "1920:1080";

const own = mode === "listen";
const folder = own ? file(`../public/voices/${STAND_IN}`) : process.env.FILM ?? file("../../../design/review/film-run");
const raw = (await readFile(own ? file(`../../../fixtures/runs/${STAND_IN}.jsonl`) : `${folder}.jsonl`, "utf8")).trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
const cues = JSON.parse(await readFile(join(folder, "cues.json"), "utf8")) as Cues;
const gloss = own ? {} : (JSON.parse(await readFile(join(folder, "gloss.json"), "utf8").catch(() => "{}")) as Record<string, string>);
const cutting = (own ? {} : JSON.parse(await readFile(join(folder, "cut.json"), "utf8").catch(() => "{}"))) as { name?: string; heard?: string[]; ask?: { item: string; answers: string[] }; past?: Record<string, string> };
const { events, voices } = withVoices(raw, cues, folder);
const ms = (e: RunEvent) => Date.parse(e.at);
const first = events.findIndex((e) => e.type === "call.started");
const zero = ms(events[first - 1]!);
const last = ms(events.at(-1)!);

/** A stretch of the run, in ms from Start, and how fast the film goes through it. */
interface Part { from: number; to: number; rate: number; hold?: number }
const parts: Part[] = [];
/** Questions to the buyer: when each was asked, and answered. */
const asks = own ? [] : events.flatMap((e) => {
  const said = e.type === "proposal.raised" && events.find((a) => a.type === "proposal.answered" && a.proposal_id === e.proposal_id);
  return said && said.type === "proposal.answered" ? [{ from: ms(e) - zero, to: ms(said) - zero, yes: said.accepted }] : [];
});
{
  const turns = [...voices!.turns].filter(([, v]) => v.voiced).map(([id, v]) => ({ from: v.from - zero, to: v.to - zero, heard: cutting.heard?.includes(id) ?? true }));
  // A little air around each sentence stays as it was.
  const loud = turns.filter((v) => v.heard).map((v) => [v.from - 100, v.to + 140] as const).sort((a, b) => a[0] - b[0]);
  const passed = turns.filter((v) => !v.heard);
  const quiet = (from: number, to: number) => {
    const rate = own ? 1 : passed.some((v) => v.from < to && v.to > from) ? PAST : FAST;
    parts.push({ from, to, rate: rate === FAST && to - from <= 500 ? 1 : rate });
  };
  /** Waiting, but for the way down and the question to the buyer, which people should see and read. */
  const wait = (from: number, to: number) => {
    let at = from;
    if (!own && from === 0) parts.push({ from, to: (at = Math.min(to, FALL)), rate: DOWN });
    for (const { from: a, to: b } of asks) {
      if (a < at || b > to) continue;
      if (a > at) quiet(at, a);
      parts.push({ from: a, to: b, rate: 1, hold: READ });
      at = b;
    }
    if (to > at) quiet(at, to);
  };
  let at = 0;
  for (const [from, to] of loud) {
    if (from > at) wait(at, from);
    if (to > at) parts.push({ from: Math.max(at, from), to, rate: 1 });
    at = Math.max(at, to);
  }
  wait(at, last - zero);
}

// What is written over the picture, by the run's time.
const calls = events.filter((e) => e.type === "call.started");
const most = events.reduce((n, e) => (e.type === "brief.set" ? e.budget_inr ?? Infinity : n), Infinity);
const over = {
  zero, slow: SLOW, own,
  parts, asks, past: PAST,
  lines: events.flatMap((e) => {
    if (e.type !== "call.turn" || !e.final) return [];
    const span = voices!.turns.get(e.turn_id)!;
    return [{ from: span.from - zero, to: span.to - zero, heard: cutting.heard?.includes(e.turn_id) ?? true, first: /-t[12]$/.test(e.turn_id), rings: ms(calls.find((c) => c.call_id === e.call_id)!) - zero, who: e.speaker, lang: e.lang, text: e.text, en: gloss[e.turn_id] ?? e.gloss_en ?? "", past: cutting.past?.[e.turn_id] }];
  }),
  marks: events.flatMap((e) => {
    const at = ms(e) - zero;
    if (e.type === "call.started") return [{ at, text: `Call ${calls.indexOf(e) + 1}` }];
    if (e.type === "call.status" && e.status === "no_answer") return [{ at, text: `Call ${calls.findIndex((c) => c.call_id === e.call_id) + 1} · no answer` }];
    if (e.type === "referral.captured") return [{ at, text: "Referral" }];
    if (e.type === "verdict.set" && e.has_item === "yes") return [{ at, text: (e.price_inr ?? 0) > most ? "Over the buyer’s limit" : "Found" }];
    if (e.type === "proposal.answered") return [{ at, text: e.accepted ? "The buyer says yes" : "The buyer says no" }];
    if (e.type === "proposal.raised") return [{ at, text: "Asks before going farther" }];
    return [];
  }),
};

/** Runs in the page before anything else: one clock for scripts and frames, whose rate can change. CSS follows through CDP. */
const slowClock = () => {
  const real = performance.now.bind(performance);
  const [later, never, frame] = [window.setTimeout.bind(window), window.clearTimeout.bind(window), window.requestAnimationFrame.bind(window)];
  let [r0, v0, rate] = [real(), real(), 1];
  const now = () => v0 + (real() - r0) * rate;
  const epoch = Date.now() - now();
  interface Timer { due: number; every: number | null; run: () => void; handle: number }
  const timers = new Map<number, Timer>();
  let ids = 1_000_000;
  const arm = (id: number, t: Timer) => {
    t.handle = later(() => {
      if (now() < t.due - 0.5) return arm(id, t);
      if (t.every === null) timers.delete(id);
      else { t.due = Math.max(now(), t.due + t.every); arm(id, t); }
      t.run();
    }, Math.max(0, (t.due - now()) / rate));
  };
  const set = (every: boolean) => (run: TimerHandler, wait = 0, ...args: unknown[]) => {
    const id = ids++;
    const t: Timer = { due: now() + wait, every: every ? Math.max(4, wait) : null, run: () => { (run as (...a: unknown[]) => void)(...args); }, handle: 0 };
    timers.set(id, t);
    arm(id, t);
    return id;
  };
  const clear = (id?: number) => {
    const t = timers.get(id!);
    if (!t) return never(id);
    never(t.handle);
    timers.delete(id!);
  };
  Object.assign(window, { setTimeout: set(false), setInterval: set(true), clearTimeout: clear, clearInterval: clear, requestAnimationFrame: (f: FrameRequestCallback) => frame(() => f(now())) });
  performance.now = now;
  Date.now = () => Math.round(epoch + now());
  const log: { real: number; page: number; rate: number }[] = [];
  Object.assign(window, { film: {
    log, now, heard: [] as [string, number][],
    pace(next: number) {
      const [r, v] = [real(), now()];
      [r0, v0, rate] = [r, v, next];
      log.push({ real: performance.timeOrigin + r, page: v, rate });
      for (const [id, t] of timers) { never(t.handle); arm(id, t); }
    },
    frame,
  } });
};

interface Film { log: { real: number; page: number; rate: number }[]; now(): number; heard: [number, number][]; pace(rate: number): void; frame: typeof requestAnimationFrame }

/** Follows the run while it is filmed: sets the page's pace, and writes the words, the labels and the speed. */
const follow = (o: typeof over) => {
  const film = (window as unknown as { film: Film }).film;
  const box = document.createElement("div");
  box.id = "film";
  // The map keeps its names clear of it.
  box.dataset.overMap = "";
  box.innerHTML = "<p class=mark></p><p class=say></p><p class=en></p><b></b>";
  document.querySelector("main > section")!.append(box);
  const [mark, say, en, speed] = [...box.children] as HTMLElement[] as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
  const put = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
  const start = film.now();
  let rate = 1;
  let lit = "";
  let asked = 0;
  const step = () => {
    const t = film.now() - start;
    // A recording waits here for its viewer. The buyer's answer, when they gave it.
    const ask = o.asks[asked];
    if (ask && t >= ask.to) {
      document.querySelectorAll<HTMLElement>("[role=alertdialog] button")[ask.yes ? 0 : 1]!.click();
      asked++;
    }
    const part = o.parts.find((p) => t < p.to);
    const want = part && part.rate <= 2 ? 1 / o.slow : 1;
    if (want !== rate) { rate = want; film.pace(rate); }
    if (!o.own) {
      const heard = o.lines.findLast((l) => l.heard && t >= l.from && t < l.to + 140);
      const fast = !heard && part?.rate === o.past;
      // A turn that goes by sped up still shows its words; what it is, and how fast, is in the corner.
      const line = heard ?? (fast ? o.lines.findLast((l) => !l.heard && t >= l.from && t < l.to + 140) : undefined);
      const skipped = fast ? o.lines.find((l) => !l.heard && l.to > t) : undefined;
      const why = skipped ? skipped.past ?? (skipped.first && t >= skipped.rings ? "Greeting, sped up. It says it is an AI." : "Rest of the call, sped up.") : "";
      put(say, line?.text ?? "");
      put(en, line?.en ?? "");
      say.lang = line?.lang ?? "";
      box.dataset.who = line?.who ?? "";
      box.toggleAttribute("data-fast", fast);
      put(mark, o.marks.findLast((m) => t >= m.at)?.text ?? "Plan");
      put(speed, part && part.rate !== 1 ? (why ? `${part.rate}× · ${why}` : `${part.rate}×`) : "");
    }
    // When the page itself lights a line, to be checked against the sound.
    const li = document.querySelector('li[data-heard="now"] time')?.textContent ?? "";
    if (li !== lit) { lit = li; film.heard.push([t, li ? 1 : 0]); }
    film.frame(step);
  };
  film.frame(step);
  return start;
};

const STYLE = `
  [class*="player"] { display: none !important }
  /* The map's licence asks for its credit. */
  main > section > p[data-over-map] { z-index: 2; }
  #film { z-index: 1; isolation: isolate; position: absolute; left: 24px; right: 24px; bottom: 52px; display: grid; gap: 6px; pointer-events: none; text-wrap: balance; }
  #film::before { content: ""; position: absolute; inset: -72px -24px -52px; z-index: -1; background: linear-gradient(to top, rgb(23 19 16 / 0.97) calc(100% - 84px), transparent); }
  #film .mark { font: 400 15px/1.3 var(--font-mono); color: var(--ink-2); }
  #film .say { min-height: 1.4em; font: 400 30px/1.4 var(--font); color: var(--ink-1); }
  #film[data-who="shop"] .say { color: var(--sodium); }
  #film .en { min-height: 1.4em; font: 400 21px/1.4 var(--font); color: var(--ink-2); }
  #film b { position: absolute; right: 0; top: 0; font: 400 15px/1.3 var(--font-mono); color: var(--sodium); }
  #film[data-fast] .say, #film[data-fast] .en { opacity: 0.72; }
  #film[data-end] .say { font: 400 24px/1.4 var(--font-display); }
  @media (max-width: 1100px) { #film .say { font-size: 25px; } #film .en { font-size: 19px; } }`;

interface Shot { name: string; real: number }

async function roll(page: Page, dir: string, act: () => Promise<unknown>): Promise<Shot[]> {
  const cdp = await page.context().newCDPSession(page);
  const shots: Shot[] = [];
  const writes: Promise<void>[] = [];
  let rolling = true;
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    if (!rolling) return;
    const name = join(dir, `${String(shots.length).padStart(6, "0")}.jpg`);
    shots.push({ name, real: (metadata.timestamp ?? 0) * 1000 });
    writes.push(writeFile(name, Buffer.from(data, "base64")));
    void cdp.send("Page.screencastFrameAck", { sessionId });
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 93, maxWidth: 1920, maxHeight: 1080 });
  await act();
  rolling = false;
  await cdp.send("Page.stopScreencast");
  await Promise.all(writes);
  return shots;
}

const filmedOptions = raw.flatMap((e) => (e.type === "brief.question" ? [e.options.map((o) => o.id)] : []));

/** The request being typed, its questions and their answers. In real time, so slowed like the rest. Returns pictures by the film's seconds. */
async function opening(page: Page, dir: string, { item, answers }: NonNullable<typeof cutting.ask>): Promise<{ name: string; at: number }[]> {
  const slow = SLOW;
  const wait = (s: number) => page.waitForTimeout(s * slow * 1000);
  const write = async (text: string) => { for (const c of text) { await page.keyboard.type(c); await wait(0.055); } };
  await page.goto(`${BASE}/app?lang=en`);
  await page.waitForSelector("[data-ready] canvas[data-frames]", { timeout: 45_000 });
  await page.addStyleTag({ content: `${STYLE} :focus-visible { outline: none !important }` });
  await page.locator("#need").focus();
  await page.mouse.move(2, 400);
  await wait(0.6);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 / slow });
  await page.evaluate((s) => (window as unknown as { film: Film }).film.pace(1 / s), slow);
  const shots = await roll(page, dir, async () => {
    await wait(0.5);
    await write(item);
    await wait(0.35);
    await page.keyboard.press("Enter");
    for (const [i, answer] of answers.entries()) {
      const open = page.locator("li[data-open]").filter({ has: page.locator("[id^=ask-]") }).last();
      await page.waitForFunction((n) => document.querySelectorAll("ol > li").length > n && document.querySelector("li[data-open] [id^=ask-]"), i, { timeout: 15_000 });
      await wait(1.5);
      const options = filmedOptions[i] ?? [];
      if (options.includes(answer)) await open.locator("ul button").nth(options.indexOf(answer)).click();
      else { await open.locator("input").click(); await write(answer); await wait(0.3); await page.keyboard.press("Enter"); }
    }
    await page.getByRole("button", { name: "Start", exact: true }).waitFor();
    await wait(1.7);
  });
  return shots.map((s) => ({ name: s.name, at: (s.real - shots[0]!.real) / slow / 1000 })).sort((x, y) => x.at - y.at);
}

/** Takes the pictures. Returns them in order, each with its place in the run. */
async function capture(dir: string): Promise<{ placed: { name: string; at: number }[]; asked: { name: string; at: number }[] }> {
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio", ...VIEW.screen] });
  const context = await browser.newContext(VIEW.page);
  if (!own) {
    await context.route(`**/recordings/${STAND_IN}`, (r) => r.fulfill({ json: raw }));
    await context.route(`**/voices/${STAND_IN}/*`, (r) => r.fulfill({ path: join(folder, r.request().url().split("/").at(-1)!) }));
  }
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error(e.message));
  const brief = raw.find((e) => e.type === "brief.set")!;
  const ready = () => page.waitForSelector("[data-ready] canvas[data-frames]", { timeout: 45_000 });

  let asked: { name: string; at: number }[] = [];
  if (cutting.ask) {
    // Its own tab: this one keeps its clock and its style.
    const first = await context.newPage();
    await first.addInitScript(slowClock);
    await mkdir(join(dir, "ask"));
    asked = await opening(first, join(dir, "ask"), cutting.ask);
    await first.close();
  } else if (!own && brief.type === "brief.set") {
    await page.goto(`${BASE}/app?lang=en&item=${encodeURIComponent(brief.item)}`);
    await ready();
    await page.locator("[data-part=price]").click();
    await page.keyboard.type(String(brief.budget_inr ?? ""));
    await page.keyboard.press("Enter");
    await page.addStyleTag({ content: ":focus-visible { outline: none !important }" });
    await page.mouse.move(2, 400);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(dir, "ask.jpg"), quality: 95 });
  }

  await page.addInitScript(slowClock);
  await page.goto(`${BASE}/app?lang=en&watch=${STAND_IN}`);
  await ready();
  await page.addStyleTag({ content: `${own ? "" : STYLE} section [data-focus]:focus-visible { outline: none }` });
  // Any press starts the voices.
  await page.mouse.click(2, 400);
  await page.mouse.move(2, 400);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(dir, "plan.jpg"), quality: 95 });

  const cdp = await context.newCDPSession(page);
  await cdp.send("Animation.enable");
  let start = 0;
  const seconds = own ? 26 : Infinity;
  const shots = await roll(page, dir, async () => {
    // In one go, so that the run's clock and the film's start together.
    start = await page.evaluate(`(() => { document.querySelector("section [data-focus]").click(); return (${follow.toString()})(${JSON.stringify(over)}); })()`);
    let rate = 1;
    const until = Math.min(last - zero, seconds * 1000) + 3200;
    for (;;) {
      const [t, now] = await page.evaluate((s) => { const f = (window as unknown as { film: Film }).film; return [f.now() - s, f.log.at(-1)?.rate ?? 1] as const; }, start);
      if (now !== rate) { rate = now; await cdp.send("Animation.setPlaybackRate", { playbackRate: rate }); }
      if (t > until) break;
      await new Promise((r) => setTimeout(r, 40));
    }
  });
  const { log, heard } = await page.evaluate(() => { const f = (window as unknown as { film: Film }).film; return { log: f.log, heard: f.heard }; });

  // Each picture's place on the run's clock.
  const origin = { real: log[0] ? log[0].real - (log[0].page - start) : 0, page: start, rate: 1 };
  const place = (real: number) => { const p = [origin, ...log].findLast((l) => l.real <= real) ?? origin; return p.page + (real - p.real) * p.rate - start; };
  const placed = shots.map((s) => ({ name: s.name, at: place(s.real) })).filter((s) => s.at >= 0)
    // On a busy machine Chrome hands some over late.
    .sort((a, b) => a.at - b.at);

  // The page's own lit lines against the cues: how far apart are they?
  const due = [...voices!.turns.values()].map((s) => s.from - zero);
  const off = heard.filter(([, on]) => on).map(([t]) => Math.min(...due.map((d) => Math.abs(d - t)))).filter((d) => d < 2000);
  console.log(`${placed.length} pictures; lines lit at most ${Math.round(Math.max(...off))} ms from the voice`);

  if (!own) {
    // The result as the page left it, with the last line over it.
    await page.evaluate(() => {
      const box = document.querySelector<HTMLElement>("#film")!;
      const end = box.cloneNode(true) as HTMLElement;
      box.style.display = "none";
      end.dataset.end = "";
      end.dataset.who = "";
      delete end.dataset.fast;
      end.children[1]!.textContent = "Real agent on Sarvam. Demo town: shops simulated.";
      end.children[2]!.textContent = "";
      end.children[3]!.textContent = "";
      box.after(end);
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(dir, "end.jpg"), quality: 95 });
  }
  await browser.close();
  return { placed, asked };
}

if (process.env.DRY) {
  console.log(`${(parts.reduce((n, p) => n + (p.to - p.from) / 1000 / p.rate + (p.hold ?? 0), 0) + 2.1).toFixed(1)} s without the opening`);
  process.exit();
}

/** Puts the pictures and the sound together. */
async function cut(dir: string, { placed, asked }: Awaited<ReturnType<typeof capture>>) {
  // The cut: the question, the plan, the run, and its answer, held.
  const scenes: Part[] = own ? [{ from: 5000, to: 25_000, rate: 1 }] : parts;
  const [ASK, PLAN, HOLD] = own ? [0, 0, 0] : cutting.heard ? [0.8, 1.2, 2.1] : [1.2, 1.5, 2.5];
  const list: string[] = [];
  const add = (name: string, s: number) => list.push(`file '${name}'\noption framerate 1000\nduration ${s.toFixed(5)}`);
  const near = (from: typeof placed, t: number) => { let [lo, hi] = [0, from.length]; while (lo < hi) { const m = (lo + hi) >> 1; if (from[m]!.at <= t) lo = m + 1; else hi = m; } return from[Math.max(0, lo - 1)]!.name; };
  const at = (t: number) => near(placed, t);
  // Either somebody asks, or two still pictures say it.
  const frames = Math.round((asked.at(-1)?.at ?? 0) * FPS);
  const OPEN = frames > 0 ? frames / FPS : ASK + PLAN;
  for (let i = 0; i < frames; i++) add(near(asked, i / FPS), 1 / FPS);
  if (!own && frames === 0) { add(join(dir, "ask.jpg"), ASK); add(join(dir, "plan.jpg"), PLAN); }
  let shown = OPEN;
  const sound: { from: number; to: number; at: number }[] = [];
  let film = 0;
  for (const p of scenes) {
    if (p.rate === 1) sound.push({ from: p.from, to: p.to, at: OPEN + film });
    const long = (p.to - p.from) / 1000 / p.rate;
    const n = Math.round((film + long) * FPS) - Math.round(film * FPS);
    for (let i = 0; i < n; i++) add(at(p.from + ((i + 0.5) / n) * (p.to - p.from)), 1 / FPS);
    film += long;
    // Just before the answer.
    if (p.hold) { add(at(p.to - 60), p.hold); film += p.hold; }
  }
  shown += film;
  if (!own) {
    add(join(dir, "end.jpg"), HOLD);
    shown += HOLD;
  }
  const all = join(dir, "list.txt");
  await writeFile(all, list.join("\n"));

  // The calls as they were heard, each stretch where the film has it, over a quiet room.
  const takes = [...voices!.calls.values()].filter((c) => c.urls.length > 0);
  const [inputs, chains]: [string[], string[]] = [[], []];
  for (const s of sound) {
    for (const take of takes) {
      const [from, to] = [Math.max(s.from, take.from - zero), Math.min(s.to, take.to - zero)];
      if (to <= from) continue;
      const [cue, long] = [(from - (take.from - zero)) / 1000, (to - from) / 1000];
      const n = inputs.length;
      inputs.push(take.urls[0]!);
      chains.push(`[${n + 1}:a]atrim=${cue.toFixed(4)}:${(cue + long).toFixed(4)},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, long - 0.04).toFixed(4)}:d=0.04,adelay=${Math.round((s.at + (from - s.from) / 1000) * 1000)}:all=1[s${n}]`);
    }
  }
  const name = own ? "app-listen" : `${cutting.name ?? "film-search"}-${mode === "wide" ? "16x9" : "1x1"}`;
  await mkdir(OUT, { recursive: true });
  const mix = join(dir, "mix.wav");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-t", shown.toFixed(3), "-i", "anoisesrc=color=brown:amplitude=0.012:sample_rate=48000:seed=7", ...inputs.flatMap((i) => ["-i", i]),
    "-filter_complex", `[0:a]lowpass=f=900[room];${chains.join(";")};[room]${inputs.map((_, i) => `[s${i}]`).join("")}amix=inputs=${inputs.length + 1}:normalize=0:duration=first[a]`,
    "-map", "[a]", "-ar", "48000", "-c:a", "pcm_f32le", mix]);
  // Louder makes the limiter work more, which takes a little back: measured, set, and measured again.
  let gain = 0;
  const level = () => `volume=${gain.toFixed(2)}dB,alimiter=limit=0.8:level=false`;
  for (let i = 0; i < 4; i++) {
    const { stderr } = spawnSync("ffmpeg", ["-hide_banner", "-i", mix, "-af", `${level()},ebur128`, "-f", "null", "-"], { encoding: "utf8" });
    gain += LUFS - Number(stderr.match(/I:\s+(-?[\d.]+) LUFS\s+Threshold/)![1]);
  }
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", all, "-i", mix,
    "-vf", `fps=${FPS},format=gbrp,scale=${SIZE}:flags=lanczos+accurate_rnd+full_chroma_int+full_chroma_inp:out_range=tv:out_color_matrix=bt709,format=yuv420p,tpad=stop_mode=clone:stop_duration=4`, "-af", level(),
    "-map", "0:v", "-map", "1:a", "-ar", "48000", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-c:a", "aac", "-b:a", "160k", "-t", shown.toFixed(3), "-movflags", "+faststart", join(OUT, `${name}.mp4`)], { stdio: ["ignore", "inherit", "inherit"] });
  console.log(`sound +${gain.toFixed(1)} dB`);
  console.log(`opening ${OPEN.toFixed(1)} s`);
  console.log(`${name}.mp4: ${shown.toFixed(1)} s, ${sound.length} stretches at 1×`);
}

// `AGAIN=<folder>` cuts pictures taken earlier, kept with `KEEP=1`.
const dir = process.env.AGAIN ?? (await mkdtemp(join(tmpdir(), "film-")));
const taken = join(dir, "taken.json");
if (!process.env.AGAIN) await writeFile(taken, JSON.stringify(await capture(dir)));
await cut(dir, JSON.parse(await readFile(taken, "utf8")) as Awaited<ReturnType<typeof capture>>);
if (process.env.KEEP || process.env.AGAIN) console.log(dir);
else await rm(dir, { recursive: true });
