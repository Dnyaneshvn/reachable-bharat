/**
 * What a visitor typed on the landing's first screen, and which recorded search answers it. Pure.
 *
 * Its own matcher rather than `match.ts`: the landing plays Pune, and `/app` reads `match` with Phaltan as the town
 * when none is named.
 */
export type Place = "narhe" | "katraj" | "phaltan" | "baramati";
export type Plays = "bulb" | "drill" | "net" | "walker" | "geyser";

export interface HeroWish {
  /** What is asked for, without the place. */
  item: string;
  place: Place;
  /** A place we have no map of, in the visitor's own words. */
  unknown: string | null;
  plays: Plays | null;
}

/** The recording each answer plays. The first two are on the first screen; the others open their replay. */
export const HERO_RUNS: Record<Plays, string> = {
  bulb: "pune-near",
  drill: "pune-budget",
  net: "phaltan-net-found",
  walker: "phaltan-widen",
  geyser: "phaltan-declined",
};
export const ON_SCREEN = ["bulb", "drill"] as const satisfies readonly Plays[];
export const onScreen = (p: Plays | null): p is (typeof ON_SCREEN)[number] => ON_SCREEN.includes(p as never);

/** The endings Marathi and Hindi put on a place, and the words before it in English: कात्रजमध्ये, पुण्यात, in Narhe. */
const place = (latin: string, devanagari: string) =>
  new RegExp(`\\s*(?:\\b(?:in|at|near|from)\\s+)?(?:\\b(?:${latin})\\b|(?:${devanagari})[\\u0900-\\u097F]*(?:\\s+(?:में|मे|के पास|से))?)`, "iu");

/** Pune first: a search named for Pune starts in Narhe, where the recordings do. */
const PLACES: [Place | "pune", RegExp][] = [
  ["katraj", place("katraj", "कात्रज")],
  ["narhe", place("narhe gaon|narhe", "न[ऱर]्हे")],
  ["pune", place("pune|poona", "पुण")],
  ["phaltan", place("phaltan|faltan", "फलट[णन]")],
  ["baramati", place("baramati", "बारामती")],
];

const RECORDED: [Plays, Place[], RegExp][] = [
  ["bulb", ["narhe"], /\bbulb|बल्ब/iu],
  ["drill", ["narhe", "katraj"], /drill|ड्रिल/iu],
  ["net", ["phaltan"], /mosquito|\bbed.?net\b|मच्छर/iu],
  ["walker", ["phaltan", "baramati"], /\bwalker\b|वॉकर|वाकर/iu],
  ["geyser", ["phaltan"], /geyser|गी[झजज़]+़?र/iu],
];

const trim = (s: string) => s.replace(/^[\s,.:]+|[\s,.:]+$/gu, "");

export function heroAsk(text: string): HeroWish {
  let item = text;
  let at: Place | null = null;
  let unknown: string | null = null;
  for (const [name, words] of PLACES) {
    if (!words.test(item)) continue;
    item = item.replace(words, " ");
    // "Katraj, Pune": the part of the city says more than the city.
    if (name === "pune") { at ??= "narhe"; continue; }
    at ??= name;
  }
  if (!at) {
    // "…, Satara" or "… in Satara". A number after a comma is a size, not a place.
    const named = /,\s*([^,\d]{2,40})$/u.exec(item) ?? /\sin\s+(\p{Lu}[\p{L} ]{1,40})$/u.exec(item);
    if (named) {
      unknown = trim(named[1]!) || null;
      if (unknown) item = item.slice(0, named.index);
    }
  }
  const where = at ?? "narhe";
  item = trim(item).replace(/\s+/gu, " ");
  return { item, place: where, unknown, plays: RECORDED.find(([, places, words]) => places.includes(where) && words.test(item))?.[0] ?? null };
}
