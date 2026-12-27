import { reduceAll, type CallTurn, type RunEvent } from "@reachable/run";
import { expect, test } from "vitest";
import en from "../i18n/en.json" with { type: "json" };
import { runLang, verdictIn } from "../i18n/index.ts";
import { testLines } from "../run/lines.ts";
import { recording } from "../run/recordings.ts";
import { storySteps } from "../run/story.ts";
import { inLanguage, inSpeech, say, SPEAKS } from "./index.ts";
import lines from "./lines.json" with { type: "json" };

// The landing's two: the bulb found nearby, and the drill that goes on to Katraj.
const found = await recording("pune-near");
const widen = await recording("pune-budget");
const DEVANAGARI = /[\u0900-\u097F]/;
const said = (events: readonly RunEvent[]) => events.filter((e): e is CallTurn => e.type === "call.turn" && e.final);

test("every line has every language, in its own script", () => {
  const block = { hi: [0x900, 0x97f], bn: [0x980, 0x9ff], ta: [0xb80, 0xbff], te: [0xc00, 0xc7f], kn: [0xc80, 0xcff] } as const;
  for (const [english, all] of Object.entries(lines)) {
    for (const [lang, [from, to]] of Object.entries(block)) {
      const text = (all as Record<string, string>)[lang];
      expect(text, `${lang}: ${english}`).toBeTruthy();
      // Latin words and the danda, which Bengali shares, are fine. Another Indian script is a slip.
      for (const c of text!) {
        const at = c.codePointAt(0)!;
        if (at >= 0x900 && at < 0xd00 && at !== 0x964) expect(at >= from && at <= to, `${lang}: ${c} in ${text}`).toBe(true);
      }
    }
  }
});

test("in English, nothing on the first screen is in another script", () => {
  // The one line the recordings left without English (fixtures/runs/README.md: a doubtful one is left out). It stays as said.
  const unsaid = said(found).filter((e) => !e.gloss_en).map((e) => e.text);
  expect([...unsaid, ...said(widen).filter((e) => !e.gloss_en).map((e) => e.text)]).toEqual(["110 रुपये, बरोबर ना?"]);
  for (const events of [found, widen]) {
    for (const e of inLanguage(events, "en")) {
      if (e.type === "call.turn" && e.final && !unsaid.includes(e.text)) expect(e.text).not.toMatch(DEVANAGARI);
      if (e.type === "lead.added") expect(e.shop.name_local).toBeUndefined();
      if (e.type === "proposal.raised") expect(e.message).not.toMatch(DEVANAGARI);
    }
  }
});

test("everything the page quotes is there in the language that was picked", async () => {
  const t = await testLines();
  const quoted = [t.opening, t.mixed, t.no, ...t.numbers, ...t.score.turns.map((x) => x.line)];
  for (const to of SPEAKS) {
    if (to === "en" || to === "mr") continue;
    for (const line of quoted) expect(inSpeech(line.gloss, to), `${to}: ${line.gloss}`).toBeTruthy();
    for (const key of ["why.here", "why.size"] as const) expect(inSpeech(en[key], to), `${to}: ${key}`).toBeTruthy();
    const [near, refer, ask] = storySteps(inLanguage(widen, to));
    const hello = said(near!.events).find((e) => e.speaker === "agent")!;
    const tip = said(refer!.events.slice(0, refer!.events.findIndex((e) => e.type === "referral.captured"))).findLast((e) => e.speaker === "shop" && e.text.length > 40)!;
    expect(hello.lang).toBe(`${to}-IN`);
    expect(tip.lang).toBe(`${to}-IN`);
    expect(tip.gloss_en).toContain("Raanvata Hardware");
    const question = ask!.events[ask!.to - 1]!;
    expect(question.type === "proposal.raised" && question.message).toBe(inSpeech((widen.find((e) => e.type === "proposal.raised") as { message_en: string }).message_en, to));
    expect(runLang(reduceAll(inLanguage(found, to)))).toBe(to);
    expect(verdictIn("yes", to)).not.toBe(en["verdict.yes"]);
  }
});

test("Marathi is the recording itself, and English goes under every other language", () => {
  expect(inLanguage(found, "mr")).toEqual(found);
  const line = { text: "हो, बरोबर.", gloss: "Yes, that’s right." };
  expect(say(line, "mr")).toEqual({ text: line.text, lang: "mr", gloss: line.gloss });
  expect(say(line, "en")).toEqual({ text: line.gloss, lang: "en", gloss: null });
  expect(say(line, "ta").gloss).toBe(line.gloss);
});

test("with the voices on, what was said stays as it is heard, with its English", () => {
  const turns = (all: typeof found) => all.filter((e) => e.type === "call.turn");
  expect(turns(inLanguage(found, "en", true))).toEqual(turns(found));
  expect(turns(inLanguage(found, "en"))).not.toEqual(turns(found));
});

test("the score of the test call runs forward, and ends in the verdict", async () => {
  const { score } = await testLines();
  score.turns.forEach((x, i) => {
    expect(x.to).toBeGreaterThan(x.from);
    if (i > 0) expect(x.from).toBeGreaterThanOrEqual(score.turns[i - 1]!.to);
  });
  expect(score.turns.at(-1)!.to).toBeLessThanOrEqual(score.hungUp);
  expect(score.hungUp).toBeLessThan(score.judged);
});
