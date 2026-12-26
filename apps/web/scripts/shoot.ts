/**
 * Photographs the site in the installed Chrome, against a running server (`npm run start` or `npm run dev`).
 *
 *   node scripts/shoot.ts poster    public/map/{night,poster}*.webp: what the landing shows before WebGL loads, or instead of it
 *   node scripts/shoot.ts review    design/review/*.png, for the design gate
 *   node scripts/shoot.ts landing   design/review/landing-*.png: every section, desktop and phone, English and Marathi
 *   node scripts/shoot.ts pricing   only the price, design/review/landing-5b-*.png and pricing-scroll.mp4 (needs ffmpeg)
 *   node scripts/shoot.ts work      public/map/work-night*.webp: the same for /app
 *   node scripts/shoot.ts app       design/review/app-*.png: every state of /app. Build with any NEXT_PUBLIC_API_URL: the calls
 *                                   to it are answered here
 *   node scripts/shoot.ts listen    design/review/listen-*.png: a recording heard, in /app, its result, /replay and on the landing
 *                                   (the film with sound is `scripts/film.ts`)
 *   node scripts/shoot.ts flow      design/review/flow-*.png and app-flow.mp4: from the globe to the first call. Needs `scripts/stand-in.ts`
 *                                   and a site built for it (ffmpeg too)
 *   node scripts/shoot.ts pune      design/review/pune-*.png: the recorded search across Pune. One of them: `pune phone-mr`
 *   node scripts/shoot.ts pune-film design/review/app-pune.mp4: the same, the calls at 4× (ffmpeg too)
 *   node scripts/shoot.ts search    design/review/app-search-recorded.mp4: one recorded search from the question to the answer (needs ffmpeg)
 *   node scripts/shoot.ts og        app/opengraph-image.png, the picture in link previews
 *   node scripts/shoot.ts descent   design/review/descent-*: the flight down, still by still, and filmed (needs ffmpeg)
 *   node scripts/shoot.ts scroll    only the pass down the page, design/review/descent-scroll.mp4 (needs ffmpeg)
 *   node scripts/shoot.ts film      design/review/01-landing.mp4 (needs ffmpeg)
 */
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const SIZES = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

async function open(browser: Browser, size: keyof typeof SIZES, path: string, settle = 1200): Promise<Page> {
  const page = await (await browser.newContext(SIZES[size])).newPage();
  return visit(page, size, path, settle);
}

async function visit(page: Page, size: keyof typeof SIZES, path: string, settle: number): Promise<Page> {
  page.on("pageerror", (e) => console.error(`${size} ${path}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") console.error(`${size} ${path}: ${m.text()}`); });
  await page.goto(BASE + path);
  // On the ground, unless the flight was asked to hold somewhere.
  await page.waitForSelector(`[data-ready]${path.includes("fall=") ? "" : ":not([data-falling])"} canvas[data-frames]`, { timeout: 45_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(settle);
  return page;
}

async function poster(browser: Browser, size: keyof typeof SIZES, name: string, query: string) {
  const page = await open(browser, size, `/lab?frame=1&still=1&${query}`);
  await page.addStyleTag({ content: "[data-hero] > :not(:first-child), [data-hero] ul { display: none !important }" });
  await webp(page, await page.screenshot(), name);
}

async function webp(page: Page, shot: Buffer, name: string) {
  const png = shot.toString("base64");
  const webp = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [img.width, img.height];
    canvas.getContext("2d")!.drawImage(img, 0, 0);
    return canvas.toDataURL("image/webp", 0.72).split(",")[1]!;
  }, png);
  const bytes = Buffer.from(webp, "base64");
  await writeFile(file(`../public/map/${name}.webp`), bytes);
  console.log(`${name}.webp ${(bytes.length / 1024).toFixed(0)} KB`);
}

/** Chrome's own screencast, kept at full quality and put back together with its real frame times. */
async function film(browser: Browser, query: string, seconds: number, path: string) {
  const page = await open(browser, "desktop", `/lab?${query}`, 0);
  await page.addStyleTag({ content: "nav { display: none !important }" });
  await roll(page, path, () => page.waitForTimeout(seconds * 1000));
}

/** Films the page while `act` runs. */
async function roll(page: Page, path: string, act: () => Promise<unknown>) {
  const cdp = await page.context().newCDPSession(page);
  const dir = await mkdtemp(join(tmpdir(), "film-"));
  const shots: { name: string; at: number }[] = [];
  const writes: Promise<void>[] = [];
  let rolling = true;
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    if (!rolling) return;
    const name = `${String(shots.length).padStart(5, "0")}.jpg`;
    shots.push({ name, at: metadata.timestamp ?? 0 });
    writes.push(writeFile(join(dir, name), Buffer.from(data, "base64")));
    void cdp.send("Page.screencastFrameAck", { sessionId });
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92 });
  await act();
  // Frames still in flight would land in the folder while it is being deleted.
  rolling = false;
  await cdp.send("Page.stopScreencast");
  await Promise.all(writes);
  // Without its own frame rate each picture lasts at least 1/25 s, and the film runs slow.
  const list = shots.map((s, i) => `file '${s.name}'\noption framerate 1000\nduration ${Math.max(0.001, (shots[i + 1]?.at ?? s.at + 0.04) - s.at).toFixed(4)}`);
  await writeFile(join(dir, "list.txt"), list.join("\n"));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"), "-vf", "fps=30,format=yuv420p,crop=trunc(iw/2)*2:trunc(ih/2)*2", "-crf", "21", "-movflags", "+faststart", path]);
  await rm(dir, { recursive: true });
  console.log(`${path}: ${shots.length} frames`);
}

/** The flight as a visitor gets it, from the first paint; then a pass down the page behind the thread. */
async function descent(browser: Browser, out: string) {
  const page = await (await browser.newContext(SIZES.desktop)).newPage();
  await roll(page, `${out}/descent.mp4`, async () => {
    await page.goto(`${BASE}/?lang=${lang}`);
    await page.waitForSelector("[data-ready]:not([data-falling])", { timeout: 30_000 });
    await page.waitForTimeout(15_000);
  });
  await page.context().close();
  await scroll(browser, out);
}

async function scroll(browser: Browser, out: string) {
  const page = await open(browser, "desktop", `/?lang=${lang}`);
  await roll(page, `${out}/descent-scroll.mp4`, () => page.evaluate(() => new Promise<void>((done) => {
    const pace = (document.documentElement.scrollHeight - innerHeight) / 24_000;
    const hello = document.querySelector("[data-way=hello]")!;
    let last = performance.now();
    let wait = 0;
    let answered = false;
    const step = (now: number) => {
      const dt = now - last;
      last = now;
      const top = hello.getBoundingClientRect().top;
      const turning = !answered && top <= 0;
      // The wheel is turned at a reader's pace. Level with Tamil it rings a little longer, and somebody answers.
      if (turning && top < -0.46 * innerHeight && wait === 0) {
        wait = now + 1400;
        setTimeout(() => { hello.querySelector("button")!.click(); answered = true; wait = performance.now() + 3200; }, 1300);
      }
      if (now > wait) scrollBy({ top: dt * (turning ? Math.min(pace, innerHeight / 4500) : pace), behavior: "instant" });
      if (scrollY + innerHeight < document.documentElement.scrollHeight - 2) requestAnimationFrame(step);
      else setTimeout(done, 1500);
    };
    requestAnimationFrame(step);
  })));
  await page.context().close();
}

async function stills(browser: Browser, size: keyof typeof SIZES, out: string) {
  const end = size === "phone" ? "-phone" : "";
  for (const at of ["0", "1.5", "3", "4.5", "6"]) {
    const page = await open(browser, size, `/lab?frame=1&still=1&lang=${lang}&fall=${at}`, 700);
    await page.screenshot({ path: `${out}/descent-${at}s${end}.png` });
    await page.context().close();
  }
  const page = await (await browser.newContext(SIZES[size])).newPage();
  await page.goto(`${BASE}/?lang=${lang}`);
  await page.waitForSelector("[data-ready]:not([data-falling])", { timeout: 30_000 });
  await page.waitForTimeout(4600);
  await page.screenshot({ path: `${out}/descent-live-ringing${end}.png` });
  await page.waitForTimeout(12_000);
  await page.screenshot({ path: `${out}/descent-live-talking${end}.png` });
  await page.context().close();
}

/** The empty town again, with the name and one line on it. The site's own fonts, so no second copy of them here. */
async function preview(browser: Browser) {
  const page = await open(browser, "desktop", "/lab?frame=1&still=1&at=86&lang=en", 0);
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.addStyleTag({ content: `
    [data-hero] > :not(:first-child), [data-hero] ul li:not(:has(button)), nav { display: none !important }
    #og { position: fixed; inset: auto 64px 56px; z-index: 9; color: #ECE4D6; }
    #og::before { content: ""; position: fixed; inset: 0; z-index: -1; background: linear-gradient(75deg, #171310 18%, transparent 62%); }
    #og [data-logo] { font-size: 88px; }
    #og [data-logo] * { animation: none !important; }
    #og p { max-width: 15em; margin-top: 22px; font: 400 38px/1.2 var(--font-display); }` });
  await page.evaluate(() => {
    const og = document.createElement("div");
    og.id = "og";
    og.innerHTML = "<p>It phones the shops near you and asks for what you need.</p>";
    og.prepend(document.querySelector("[data-logo]")!.cloneNode(true));
    document.body.append(og);
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: file("../app/opengraph-image.png") });
}

const REVIEW: [name: string, path: string][] = [
  ["01-landing", "/lab?still=1&frame=1"],
  ["02-call", "/lab?still=1&frame=2"],
  ["03-gate", "/lab?still=1&frame=3"],
  ["01b-landing-found", "/lab?still=1&frame=1&at=86"],
  ["02b-call-found", "/lab?still=1&frame=2&at=86"],
  ["04-replay-ledger", "/replay/phaltan-net-found?at=88"],
  ["04b-replay-widen-ledger", "/replay/phaltan-widen?at=81"],
  ["05-try", "/try?"],
  ["06-live-partial", "/replay/live-found?at=13"],
  ["06b-live-referral", "/replay/live-referral?at=50"],
];

/** One pass down the landing, as a reader would go: sections in full, and the map at the end of each step. */
/** The three plans, all lit. */
async function pricing(page: Page, path: string) {
  // Taller, so that the whole section and the light are in one picture: a picture of the element alone would scroll away from it.
  const { width, height } = page.viewportSize()!;
  const wide = width >= 760;
  if (wide) await page.setViewportSize({ width, height: 1300 });
  for (let k = 0; k < 6; k++) {
    // More than once: the page above can still change height as it comes past.
    await page.evaluate(() => scrollBy({ top: document.querySelector("[data-way=plans]")!.getBoundingClientRect().bottom - innerHeight * (innerWidth < 760 ? 0.6 : 0.86), behavior: "instant" }));
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(3200);
  if (wide) await page.screenshot({ path });
  else await page.locator("section:has(> [data-way=plans])").screenshot({ path });
  await page.setViewportSize({ width, height });
}

async function landing(browser: Browser, size: keyof typeof SIZES, lang: string, out: string) {
  // As a reader leaves it: the English page with the calls in Tamil, the Marathi page in Marathi.
  const page = await open(browser, size, `/?lang=${lang}&speaks=${lang === "en" ? "ta" : lang}`);
  const save = (name: string) => `${out}/landing-${name}-${lang}${size === "phone" ? "-phone" : ""}.png`;
  await page.screenshot({ path: save("1-hero") });
  const section = async (name: string, css: string) => {
    const el = page.locator(css);
    await el.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1900);
    await el.screenshot({ path: save(name) });
  };
  await page.evaluate(() => {
    const r = document.querySelector("[data-way=hello]")!.getBoundingClientRect();
    const all = [...document.querySelectorAll<HTMLInputElement>("[data-way=hello] input")];
    scrollBy({ top: r.top + (all.findIndex((i) => i.checked) / (all.length - 1)) * (r.height - innerHeight), behavior: "instant" });
  });
  await page.waitForSelector("[data-way=hello] canvas[data-drawn]", { timeout: 20_000 });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: save("1b-hello-answered") });
  await section("2-problem", "main > div:last-of-type > section:nth-of-type(2)");
  await section("3-how-0-title", "#how > header");
  for (const [i, step] of ["near", "refer", "ask", "ledger"].entries()) {
    // In two moves, so that the second map is there and the camera has somewhere to come from.
    for (const part of [0.2, 0.74]) {
      await page.evaluate(([name, p]) => {
        const box = document.querySelector(`[data-step=${name}]`)!.getBoundingClientRect();
        const line = innerHeight * (innerWidth < 760 ? 0.86 : 0.7);
        scrollBy({ top: box.top + box.height * Number(p) - line, behavior: "instant" });
      }, [step, part] as const);
      await page.waitForSelector("#how [data-ready] canvas[data-frames]", { timeout: 20_000 });
      await page.waitForTimeout(part > 0.5 ? 2600 : 300);
    }
    await page.screenshot({ path: save(`3-how-${i + 1}`) });
  }
  await section("4-hard", "main > div:last-of-type > section:nth-of-type(4)");
  await section("5-sarvam", "main > div:last-of-type > section:nth-of-type(5)");
  await pricing(page, save("5b-pricing"));
  await section("6-watch", "main > div:last-of-type > section:nth-of-type(7)");
  await section("7-footer", "footer");
  await page.context().close();
}

/** Before anybody has answered: the wheel ringing, level with Hindi, and the pointer on the button. */
async function ringing(browser: Browser, size: keyof typeof SIZES, lang: string, out: string) {
  const page = await open(browser, size, `/?lang=${lang}`);
  await page.evaluate(() => scrollBy({ top: document.querySelector("[data-way=hello]")!.getBoundingClientRect().top + (innerHeight * 1.15) / 6, behavior: "instant" }));
  await page.waitForSelector("[data-way=hello] canvas[data-drawn]", { timeout: 20_000 });
  await page.waitForTimeout(1200);
  // The same moment of every animation: the press.
  await page.evaluate(() => { for (const a of document.querySelector("[data-way=hello]")!.getAnimations({ subtree: true })) if (a.effect!.getComputedTiming().iterations === Infinity) { a.pause(); a.currentTime = 2600; } });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/landing-1b-hello-ringing-${lang}${size === "phone" ? "-phone" : ""}.png` });
  await page.context().close();
}

const EVENTS = file("../../../fixtures/runs/");
const read = async (id: string) => (await readFile(join(EVENTS, `${id}.jsonl`), "utf8")).trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);

/** Every state of the workspace. */
const APP: [name: string, path: string, act?: (page: Page) => Promise<unknown>][] = [
  ["1-ask", "/app?"],
  ["1b-ask-limits", "/app?item=mosquito net", (p) => p.locator("[data-part=price]").click()],
  ["2-plan", "/app?watch=phaltan-net-found"],
  ["3-live", "/app?watch=phaltan-net-found&at=62"],
  ["3b-referral", "/app?watch=phaltan-net-found&at=46"],
  ["4-consent", "/app?watch=phaltan-widen&at=46"],
  ["5-result", "/app?watch=phaltan-net-found&at=88"],
  ["5b-listen", "/app?watch=phaltan-net-found&at=88", async (p) => {
    await p.locator("article section [aria-expanded=false]", { hasText: /^(Listen|ऐका)$/ }).click();
    await p.waitForTimeout(16_000);
    await p.locator("article canvas").first().scrollIntoViewIfNeeded();
  }],
  ["6-nobody", "/app?watch=phaltan-declined&at=60"],
  ["7-searches", "/app?", (p) => p.locator("nav button").last().click()],
  ["8-cap", "/app?item=mosquito net", async (p) => {
    await p.locator("button[type=submit]").click();
    await p.locator("[role=alert]:not(:empty)").waitFor();
  }],
];

async function app(browser: Browser, size: keyof typeof SIZES, lang: string, out: string, only?: string) {
  const context = await browser.newContext(SIZES[size]);
  await context.route("**/api/search", (r) => r.fulfill({
    status: r.request().method() === "OPTIONS" ? 200 : 429, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
    body: JSON.stringify({ error: { code: "daily_cap", message: "", retry_after_s: 3600 } }),
  }));
  // No recording ends with every shop tried and nothing left to ask, so this one's question is taken out.
  await context.route("**/recordings/phaltan-declined", async (r) => {
    const events = (await read("phaltan-declined")).filter((e) => !String(e.type).startsWith("proposal."));
    r.fulfill({ json: events.map((e) => (e.type === "run.ended" ? { ...e, reason: "exhausted" } : e.type === "summary.ready" ? { ...e,
      text: "फलटण की तीनों दुकानों से बात हुई, 2 kW का एलिमेंट किसी के पास नहीं है।", text_en: "We spoke to all three shops in Phaltan, and none has the 2 kW element." } : e)) });
  });
  const kept = [["phaltan-net-found", "found", 40], ["phaltan-widen", "found", 190], ["phaltan-declined", "declined", 1500]] as const;
  const list = await Promise.all(kept.map(async ([id, outcome, ago]) => {
    const brief = (await read(id)).find((e) => e.type === "brief.set")!;
    return { id, at: Date.now() - ago * 60_000, text: brief.item, limits: { price: brief.budget_inr, by: "any", km: 5 }, speaks: "mr", item: brief.item, item_en: brief.item_en, outcome, recording: id };
  }));
  for (const [name, path, act] of APP) {
    if (only && !only.split(",").includes(name.split("-")[0]!)) continue;
    const page = await context.newPage();
    await page.addInitScript((all) => localStorage.setItem("reachable.searches", all), JSON.stringify(name === "7-searches" ? list : []));
    await visit(page, size, `${path}&lang=${lang}`, 2600);
    await act?.(page);
    await page.mouse.move(2, 400);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/app-${name}-${lang}${size === "phone" ? "-phone" : ""}.png` });
    await page.close();
  }
  await context.close();
}

/** A recorded search with its voices on. */
async function listen(browser: Browser, size: keyof typeof SIZES, lang: string, out: string) {
  const WORD = { en: ["Listen", "Hear a call"], mr: ["ऐका", "एक कॉल ऐका"] }[lang]!;
  const context = await browser.newContext(SIZES[size]);
  const shot = async (page: Page, name: string) => {
    await page.mouse.move(2, 400);
    await page.screenshot({ path: `${out}/listen-${name}-${lang}${size === "phone" ? "-phone" : ""}.png` });
  };
  const on = (page: Page) => page.getByRole("button", { name: WORD[0], exact: true }).first().click();
  const heard = (page: Page, who: string) => page.waitForSelector(`li[data-heard="now"][data-speaker="${who}"]`, { timeout: 30_000 });
  await Promise.all([
    (async () => {
      const page = await visit(await context.newPage(), size, `/app?watch=demo-referral&lang=${lang}`, 1500);
      await shot(page, "1-plan");
      await on(page);
      await page.locator("section [data-focus]").click();
      await heard(page, "agent");
      await page.waitForTimeout(1800);
      await shot(page, "2-agent");
      await heard(page, "shop");
      await page.waitForTimeout(3600);
      await shot(page, "3-shop");
    })(),
    (async () => {
      const page = await visit(await context.newPage(), size, `/app?watch=demo-referral&at=69&lang=${lang}`, 1500);
      await page.locator("article section [aria-expanded=false]", { hasText: WORD[0]! }).last().click();
      await heard(page, "shop");
      await page.waitForTimeout(3000);
      await page.locator("article canvas").first().scrollIntoViewIfNeeded();
      await shot(page, "4-result");
    })(),
    (async () => {
      const page = await visit(await context.newPage(), size, `/?lang=${lang}`, 500);
      const hear = page.getByRole("button", { name: WORD[1] });
      await hear.scrollIntoViewIfNeeded();
      await page.waitForTimeout(1500);
      await shot(page, "5-landing");
      await hear.click();
      await heard(page, "shop");
      await page.waitForTimeout(3000);
      await page.evaluate(() => scrollBy({ top: document.querySelector("#how canvas")!.getBoundingClientRect().top - innerHeight * 0.3, behavior: "instant" }));
      await page.waitForTimeout(500);
      await shot(page, "6-landing-heard");
    })(),
  ]);
  await context.close();
}

const FLOW = { en: { item: "pressure cooker", start: "Start" }, mr: { item: "प्रेशर कुकर", start: "सुरू करा" } } as const;

/** The stand-in asks its questions in Phaltan. */
async function inPhaltan(page: Page) {
  await page.locator("nav [aria-expanded]").click();
  await page.locator("#towns li button", { hasText: /Phaltan|फलटण/ }).click();
  await page.mouse.move(2, 400);
  await page.waitForTimeout(1500);
}

/** Every state between the empty page and the first call. */
async function flow(browser: Browser, size: keyof typeof SIZES, lang: keyof typeof FLOW, out: string) {
  const page = await open(browser, size, `/app?lang=${lang}`, 1500);
  const shot = async (name: string) => page.screenshot({ path: `${out}/flow-${name}-${lang}${size === "phone" ? "-phone" : ""}.png` });
  const away = () => page.mouse.move(2, 400);
  await inPhaltan(page);
  await shot("1-empty");
  await page.locator("nav [aria-expanded]").click();
  await page.waitForTimeout(400);
  await shot("2-town");
  await page.keyboard.press("Escape");
  await page.locator("#need").fill(FLOW[lang].item);
  await page.locator("form button[type=submit]").click();
  for (const [i, id] of ["q-size", "q-price"].entries()) {
    await page.waitForSelector(`#ask-${id}`);
    await away();
    // Past the moment in which the last answer lights up.
    await page.waitForTimeout(1700);
    await shot(`${3 + i}-question-${i + 1}`);
    await page.locator("form ul button").nth(1).click();
  }
  const start = page.getByRole("button", { name: FLOW[lang].start, exact: true });
  await start.waitFor();
  await away();
  await page.waitForTimeout(900);
  await shot("5-plan");
  await start.click();
  if (size === "desktop") {
    await page.waitForTimeout(1100);
    await shot("6-descent");
  }
  await page.waitForSelector("main:not([data-whole])");
  await page.waitForTimeout(2200);
  await shot("7-first-call");
  await page.context().close();
}

/** `pune-farther`, stopped at each of its states. */
async function pune(browser: Browser, size: keyof typeof SIZES, lang: keyof typeof FLOW, out: string) {
  const page = await open(browser, size, `/app?lang=${lang}`, 1500);
  const shot = async (name: string) => page.screenshot({ path: `${out}/pune-${name}-${lang}${size === "phone" ? "-phone" : ""}.png` });
  await page.locator("nav [aria-expanded]").click();
  await page.waitForTimeout(400);
  await shot("1-town");
  await page.goto(`${BASE}/app?lang=${lang}&watch=pune-farther`);
  await page.waitForSelector("[data-ready] canvas[data-frames]");
  await page.waitForTimeout(1500);
  await shot("2-plan");
  await puneFarther(page, lang, "4×", shot);
  await page.context().close();
}

async function puneFarther(page: Page, lang: keyof typeof FLOW, speed: string, shot: (name: string) => Promise<unknown> = async () => {}) {
  await page.getByRole("button", { name: FLOW[lang].start, exact: true }).click();
  await page.waitForSelector("main:not([data-whole])");
  await page.waitForTimeout(2000);
  await shot("3-narhe");
  await page.getByRole("button", { name: speed, exact: true }).click();
  await page.waitForSelector("[role=alertdialog]", { timeout: 120_000 });
  // The camera takes a second and a half to get both ends in, and then everything is still.
  await page.waitForTimeout(3500);
  await shot("4-asks");
  await page.locator("[role=alertdialog] button").first().click();
  await page.waitForSelector("[role=alertdialog]", { state: "detached" });
  await page.waitForTimeout(3500);
  await shot("5-katraj");
  await page.waitForSelector("main[data-stage=result]", { timeout: 90_000 });
  await page.waitForTimeout(3000);
  await shot("6-found");
}

async function flowFilm(browser: Browser, out: string) {
  const page = await open(browser, "desktop", `/app?lang=${lang}`, 800);
  const { item, start } = FLOW[lang as keyof typeof FLOW];
  await inPhaltan(page);
  await roll(page, `${out}/app-flow.mp4`, async () => {
    await page.waitForTimeout(2500);
    await page.locator("#need").pressSequentially(item, { delay: 70 });
    await page.waitForTimeout(500);
    await page.locator("form button[type=submit]").click();
    for (const id of ["q-size", "q-price"]) {
      await page.waitForSelector(`#ask-${id}`);
      await page.waitForTimeout(1500);
      await page.locator("form ul button").nth(1).click();
    }
    await page.getByRole("button", { name: start, exact: true }).waitFor();
    await page.waitForTimeout(2200);
    await page.getByRole("button", { name: start, exact: true }).click();
    await page.waitForTimeout(10_000);
  });
  await page.context().close();
}

/** One whole recorded search, the way a visitor would run it: typed, planned, watched, asked and answered. */
async function search(browser: Browser, out: string) {
  const page = await open(browser, "desktop", `/app?lang=${lang}`);
  await page.context().route("**/api/search", (r) => r.abort());
  await roll(page, `${out}/app-search-recorded.mp4`, async () => {
    await page.waitForTimeout(1200);
    await page.locator("#need").pressSequentially("walker for an elderly person", { delay: 70 });
    await page.locator("[data-part=price]").click();
    await page.keyboard.type("2500", { delay: 120 });
    await page.keyboard.press("Enter");
    await page.waitForTimeout(700);
    await page.locator("button[type=submit]").click();
    await page.waitForTimeout(2200);
    await page.locator("form ul button").first().click();
    await page.waitForTimeout(3200);
    await page.locator("section [data-focus]").click();
    await page.getByRole("button", { name: "2×" }).click();
    await page.locator("[role=alertdialog]").waitFor({ timeout: 240_000 });
    await page.waitForTimeout(6000);
    await page.locator("[role=alertdialog] button").first().click();
    await page.locator("article h1").waitFor({ timeout: 240_000 });
    await page.waitForTimeout(6000);
  });
  await page.context().close();
}

const mode = process.argv[2];
const lang = process.env.LANG_UI ?? "en";
const out = process.env.OUT ?? file("../../../design/review");
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  if (mode === "poster") {
    // The start of the flight; and the end, for whoever asked for less motion or has no WebGL. Event 7 is the last shop
    // found before the first call: the whole search in view, nothing lit yet.
    await Promise.all([["night", "fall=0"], ["poster", "at=7"]].flatMap(([name, query]) => [
      poster(browser, "desktop", name!, query!), poster(browser, "phone", `${name}-phone`, query!),
    ]));
  } else if (mode === "work") {
    // India as `/app` opens on it. The town's own pictures, work.webp and work-phone.webp, were taken before there was a globe here.
    for (const size of ["desktop", "phone"] as const) {
      const page = await (await browser.newContext({ ...SIZES[size], reducedMotion: "reduce" })).newPage();
      await visit(page, size, "/app", 1200);
      await page.addStyleTag({ content: "main > div, main section > header, main section > p, main section > div:not(:first-child), main section ul, main section picture { display: none !important }" });
      await webp(page, await page.locator("main > section").screenshot(), size === "phone" ? "work-night-phone" : "work-night");
      await page.context().close();
    }
  } else if (mode === "app") {
    await mkdir(out, { recursive: true });
    await Promise.all((["desktop", "phone"] as const).flatMap((size) => ["en", "mr"].map((l) => app(browser, size, l, out, process.argv[3]))));
  } else if (mode === "listen") {
    await mkdir(out, { recursive: true });
    // Two pages of the four at a time: they have to keep up with a voice.
    for (const size of ["desktop", "phone"] as const) await Promise.all(["en", "mr"].map((l) => listen(browser, size, l, out)));
  } else if (mode === "pune") {
    await mkdir(out, { recursive: true });
    for (const size of ["desktop", "phone"] as const) for (const l of ["en", "mr"] as const) if (!process.argv[3] || `${size}-${l}` === process.argv[3]) await pune(browser, size, l, out);
  } else if (mode === "pune-film") {
    const page = await open(browser, "desktop", `/app?lang=${lang}&watch=pune-farther`, 1200);
    await roll(page, `${out}/app-pune.mp4`, async () => { await page.waitForTimeout(2500); await puneFarther(page, lang as keyof typeof FLOW, "4×"); await page.waitForTimeout(2500); });
    await page.context().close();
  } else if (mode === "flow") {
    await mkdir(out, { recursive: true });
    // One at a time: the globe turns while the picture is taken.
    for (const size of ["desktop", "phone"] as const) for (const l of ["en", "mr"] as const) await flow(browser, size, l, out);
    await flowFilm(browser, out);
  } else if (mode === "search") {
    await search(browser, out);
  } else if (mode === "scroll") {
    await scroll(browser, out);
  } else if (mode === "descent") {
    await mkdir(out, { recursive: true });
    await Promise.all([stills(browser, "desktop", out), stills(browser, "phone", out)]);
    // On its own: other pages would take frames from it.
    await descent(browser, out);
  } else if (mode === "og") {
    await preview(browser);
  } else if (mode === "landing") {
    await mkdir(out, { recursive: true });
    await Promise.all((["desktop", "phone"] as const).flatMap((size) => ["en", "mr"].map((l) => landing(browser, size, l, out))));
    await Promise.all((["desktop", "phone"] as const).map((size) => ringing(browser, size, lang, out)));
  } else if (mode === "pricing") {
    await mkdir(out, { recursive: true });
    await Promise.all((["desktop", "phone"] as const).flatMap((size) => ["en", "mr"].map(async (l) => {
      const page = await open(browser, size, `/?lang=${l}&speaks=${l === "en" ? "ta" : l}`);
      await pricing(page, `${out}/landing-5b-pricing-${l}${size === "phone" ? "-phone" : ""}.png`);
      await page.context().close();
    })));
    const page = await open(browser, "desktop", `/?lang=${lang}&speaks=ta`);
    await page.evaluate(() => scrollBy({ top: document.querySelector("[data-label='5']")!.getBoundingClientRect().top - innerHeight * 0.62, behavior: "instant" }));
    await page.waitForTimeout(900);
    await roll(page, `${out}/pricing-scroll.mp4`, () => page.evaluate(() => new Promise<void>((done) => {
      const plans = document.querySelector("[data-way=plans]")!;
      let last = performance.now();
      let y = scrollY;
      const step = (now: number) => {
        y += Math.min(100, now - last) * 0.12;
        last = now;
        scrollTo({ top: y, behavior: "instant" });
        if (plans.getBoundingClientRect().bottom > innerHeight * 0.72) requestAnimationFrame(step);
        else setTimeout(done, 1500);
      };
      requestAnimationFrame(step);
    })));
    await page.context().close();
  } else if (mode === "film") {
    await mkdir(out, { recursive: true });
    await film(browser, process.env.QUERY ?? `frame=1&speed=3&lang=${lang}`, 15, `${out}/${process.env.NAME ?? "01-landing"}.mp4`);
  } else {
    await mkdir(out, { recursive: true });
    const jobs = REVIEW.flatMap((shot) => (["desktop", "phone"] as const).map((size) => [...shot, size] as const));
    // Four WebGL pages at a time: quick, without starving the GPU.
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const [name, path, size] = job;
        const page = await open(browser, size, `${path}&lang=${lang}`);
        await page.screenshot({ path: `${out}/${name}${size === "phone" ? "-phone" : ""}.png` });
        await page.context().close();
      }
    }));
  }
} finally {
  await browser.close();
}
