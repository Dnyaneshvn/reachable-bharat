/**
 * Photographs the lab in the installed Chrome, against a running server (`npm run start` or `npm run dev`).
 *
 *   node scripts/shoot.ts poster    public/map/poster*.webp: the empty town the page shows before WebGL loads
 *   node scripts/shoot.ts review    design/review/*.png, for the design gate
 *   node scripts/shoot.ts film      design/review/01-landing.mp4 (needs ffmpeg)
 */
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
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

async function open(browser: Browser, size: keyof typeof SIZES, query: string, settle = 1200): Promise<Page> {
  const page = await (await browser.newContext(SIZES[size])).newPage();
  page.on("pageerror", (e) => console.error(`${size} ${query}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") console.error(`${size} ${query}: ${m.text()}`); });
  await page.goto(`${BASE}/lab?${query}`);
  await page.waitForSelector("[data-ready] canvas[data-frames]", { timeout: 45_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(settle);
  return page;
}

async function poster(browser: Browser, size: keyof typeof SIZES, name: string) {
  // Event 7 is the last shop found before the first call: the whole search in view, nothing lit yet.
  const page = await open(browser, size, "frame=1&still=1&at=7");
  await page.addStyleTag({ content: "main > div > :not(:first-child), main ul, main p { display: none !important }" });
  const png = (await page.screenshot()).toString("base64");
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
  const page = await open(browser, "desktop", query, 0);
  await page.addStyleTag({ content: "nav { display: none !important }" });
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
  await page.waitForTimeout(seconds * 1000);
  // Frames still in flight would land in the folder while it is being deleted.
  rolling = false;
  await cdp.send("Page.stopScreencast");
  await Promise.all(writes);
  const list = shots.map((s, i) => `file '${s.name}'\nduration ${Math.max(0.001, (shots[i + 1]?.at ?? s.at + 0.04) - s.at).toFixed(4)}`);
  await writeFile(join(dir, "list.txt"), list.join("\n"));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-i", join(dir, "list.txt"), "-vf", "fps=30,format=yuv420p,crop=trunc(iw/2)*2:trunc(ih/2)*2", "-crf", "21", "-movflags", "+faststart", path]);
  await rm(dir, { recursive: true });
  console.log(`${path}: ${shots.length} frames`);
}

const REVIEW: [name: string, query: string][] = [
  ["01-landing", "frame=1"],
  ["02-call", "frame=2"],
  ["03-gate", "frame=3"],
  ["01b-landing-found", "frame=1&at=86"],
  ["02b-call-found", "frame=2&at=86"],
];

const mode = process.argv[2];
const lang = process.env.LANG_UI ?? "mr";
const out = process.env.OUT ?? file("../../../design/review");
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  if (mode === "poster") {
    await Promise.all([poster(browser, "desktop", "poster"), poster(browser, "phone", "poster-phone")]);
  } else if (mode === "film") {
    await mkdir(out, { recursive: true });
    await film(browser, process.env.QUERY ?? `frame=1&speed=3&lang=${lang}`, 15, `${out}/${process.env.NAME ?? "01-landing"}.mp4`);
  } else {
    await mkdir(out, { recursive: true });
    const jobs = REVIEW.flatMap((shot) => (["desktop", "phone"] as const).map((size) => [...shot, size] as const));
    // Four WebGL pages at a time: quick, without starving the GPU.
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const [name, query, size] = job;
        const page = await open(browser, size, `${query}&still=1&lang=${lang}`);
        await page.screenshot({ path: `${out}/${name}${size === "phone" ? "-phone" : ""}.png` });
        await page.context().close();
      }
    }));
  }
} finally {
  await browser.close();
}
