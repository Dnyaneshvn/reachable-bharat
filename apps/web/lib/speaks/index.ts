/**
 * The language the landing's example calls are shown in. The runs were recorded in Marathi; `lines.json` has every line
 * the page shows from them in five more languages, under its English. Other pages show recordings as they were made.
 */
import type { Lang, RunEvent, Shop } from "@reachable/run";
import lines from "./lines.json" with { type: "json" };

export const SPEAKS = ["en", "mr", "hi", "ta", "te", "kn", "bn"] as const;
export type Speaks = (typeof SPEAKS)[number];
export const isSpeaks = (v: unknown): v is Speaks => SPEAKS.includes(v as Speaks);

/** [in English, in itself] */
export const SPOKEN: Record<Speaks, readonly [string, string]> = {
  en: ["English", "English"], mr: ["Marathi", "मराठी"], hi: ["Hindi", "हिंदी"], ta: ["Tamil", "தமிழ்"],
  te: ["Telugu", "తెలుగు"], kn: ["Kannada", "ಕನ್ನಡ"], bn: ["Bengali", "বাংলা"],
};

const table: Record<string, Partial<Record<Speaks, string>>> = lines;
const plain = (s: string) => s.replaceAll("'", "’");
const byPlain = new Map(Object.entries(table).map(([en, all]) => [plain(en), all]));

/** An English line in another language, if there is one. */
export const inSpeech = (en: string, to: Speaks): string | undefined => (to === "en" ? en : byPlain.get(plain(en))?.[to]);

export interface Said { text: string; lang: Speaks; gloss: string | null }

/** A recorded Marathi line and its English, as `to` hears it: the words, and English under them unless they are English. */
export function say(line: { text: string; gloss: string }, to: Speaks): Said {
  if (to === "en") return { text: line.gloss, lang: "en", gloss: null };
  const text = to === "mr" ? line.text : inSpeech(line.gloss, to) ?? line.text;
  return { text, lang: to, gloss: text === line.gloss ? null : line.gloss };
}

const code = (to: Speaks) => `${to}-IN` as Lang;

/**
 * The same run, held in another language: what was said, the shops' boards, and the question to the buyer.
 * `heard`: its voices are on, so what was said stays in the language they say it in.
 */
export function inLanguage(events: readonly RunEvent[], to: Speaks, heard = false): RunEvent[] {
  if (to === "mr") return [...events];
  const board = (shop: Shop): Shop => {
    const { name_local, ...rest } = shop;
    const name = to === "en" ? undefined : inSpeech(shop.name, to) ?? name_local;
    return name ? { ...rest, name_local: name } : rest;
  };
  return events.map((e): RunEvent => {
    if (e.type === "run.started") return { ...e, buyer_lang: code(to) };
    if (e.type === "lead.added") return { ...e, shop: board(e.shop) };
    if (e.type === "call.turn" && e.gloss_en && !heard) {
      const { gloss_en, ...rest } = e;
      // English needs no line under it. A line nobody translated stays as it was recorded.
      if (to === "en") return { ...rest, text: gloss_en, lang: code(to) };
      const text = inSpeech(gloss_en, to);
      return text ? { ...e, text, lang: code(to) } : e;
    }
    if (e.type === "proposal.raised" && e.message_en) return { ...e, message: inSpeech(e.message_en, to) ?? e.message };
    if (e.type === "summary.ready" && to === "en") return { ...e, text: e.text_en, lang: code(to) };
    return e;
  });
}
