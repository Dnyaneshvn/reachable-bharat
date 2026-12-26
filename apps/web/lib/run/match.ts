/** What a visitor typed on the landing: which town, and whether one of the recorded searches is about that. Pure. */
export type Town = "phaltan" | "baramati";

export interface Wish {
  item: string;
  town: Town;
  /** A place we have no map of, in the visitor's own words. */
  unknown: string | null;
  plays: "net" | "walker" | "geyser" | null;
}

/** With the endings Marathi and Hindi put on a place: फलटणमध्ये, बारामतीत. */
const TOWNS: [Town, RegExp][] = [
  ["phaltan", /\s*(?:\b(?:in|at|near)\s+)?(?:\b(?:phaltan|faltan)\b|फलट[णन][\u0900-\u097F]*(?:\s+(?:में|मे|के पास))?)/iu],
  ["baramati", /\s*(?:\b(?:in|at|near)\s+)?(?:\bbaramati\b|बारामती[\u0900-\u097F]*(?:\s+(?:में|मे|के पास))?)/iu],
];

const RECORDED: [NonNullable<Wish["plays"]>, Town[], RegExp][] = [
  ["net", ["phaltan"], /mosquito|\bbed.?net\b|मच्छर/iu],
  ["walker", ["phaltan", "baramati"], /\bwalker\b|वॉकर|वाकर/iu],
  ["geyser", ["phaltan"], /geyser|गी[झजज़]+़?र/iu],
];

const trim = (s: string) => s.replace(/^[\s,.]+|[\s,.]+$/gu, "");

export function match(text: string): Wish {
  let item = text;
  let town: Town | null = null;
  let unknown: string | null = null;
  for (const [name, words] of TOWNS) {
    if (!words.test(item)) continue;
    town = name;
    item = item.replace(words, " ");
    break;
  }
  if (!town) {
    // "…, Satara" or "… in Satara". A number after a comma is a size, not a place.
    const place = /,\s*([^,\d]{2,40})$/u.exec(item) ?? /\sin\s+(\p{Lu}[\p{L} ]{1,40})$/u.exec(item);
    if (place) {
      unknown = trim(place[1]!) || null;
      if (unknown) item = item.slice(0, place.index);
    }
  }
  const at = town ?? "phaltan";
  item = trim(item).replace(/\s+/gu, " ");
  return { item, town: at, unknown, plays: RECORDED.find(([, towns, words]) => towns.includes(at) && words.test(item))?.[0] ?? null };
}
