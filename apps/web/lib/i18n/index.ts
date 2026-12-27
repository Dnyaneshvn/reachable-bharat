import type { HasItem } from "@reachable/run";
import { inSpeech, isSpeaks, type Speaks } from "../speaks/index.ts";
import en from "./en.json" with { type: "json" };
import hi from "./hi.json" with { type: "json" };
import mr from "./mr.json" with { type: "json" };

export const UI_LANGS = ["en", "mr", "hi"] as const;
export type UiLang = (typeof UI_LANGS)[number];
export type MessageKey = keyof typeof en;
/** Keys that come in a singular and a plural form. */
export type CountKey = Extract<MessageKey, `${string}.one`> extends `${infer K}.one` ? K : never;

export const messages: Record<UiLang, Record<MessageKey, string>> = { mr, hi, en };

/** Each language's own name for itself, so it is the same in every message file. */
export const LANG_NAME: Record<UiLang, string> = { mr: "मराठी", hi: "हिंदी", en: "English" };

export const isUiLang = (v: unknown): v is UiLang => UI_LANGS.includes(v as UiLang);

export interface Translate {
  (key: MessageKey, values?: Record<string, string | number>): string;
  count(key: CountKey, n: number, values?: Record<string, string | number>): string;
  lang: UiLang;
}

export function translator(lang: UiLang): Translate {
  const t = (key: MessageKey, values: Record<string, string | number> = {}) =>
    messages[lang][key].replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
  return Object.assign(t, {
    lang,
    // Marathi, Hindi and English all switch at one for the counts we show.
    count: (key: CountKey, n: number, values = {}) => t(`${key}.${n === 1 ? "one" : "other"}`, { n, ...values }),
  });
}

/** Town names arrive in Latin script. Only the ones on the baked maps are translated. */
const TOWNS: Record<string, Record<UiLang, string>> = {
  Phaltan: { mr: "फलटण", hi: "फलटण", en: "Phaltan" },
  Baramati: { mr: "बारामती", hi: "बारामती", en: "Baramati" },
  Pune: { mr: "पुणे", hi: "पुणे", en: "Pune" },
  Narhe: { mr: "नऱ्हे", hi: "नर्हे", en: "Narhe" },
  Dhayari: { mr: "धायरी", hi: "धायरी", en: "Dhayari" },
  "Sinhgad Road": { mr: "सिंहगड रस्ता", hi: "सिंहगढ़ रोड", en: "Sinhgad Road" },
  Katraj: { mr: "कात्रज", hi: "कात्रज", en: "Katraj" },
  Bibwewadi: { mr: "बिबवेवाडी", hi: "बिबवेवाड़ी", en: "Bibwewadi" },
  "Market Yard": { mr: "मार्केट यार्ड", hi: "मार्केट यार्ड", en: "Market Yard" },
};
export const townName = (name: string, lang: UiLang) => TOWNS[name]?.[lang] ?? name;

const STATES: Record<string, Record<UiLang, string>> = {
  Maharashtra: { mr: "महाराष्ट्र", hi: "महाराष्ट्र", en: "Maharashtra" },
  // Where a place can be chosen now. The rest are written as OpenStreetMap has them.
  "Tamil Nadu": { mr: "तमिळनाडू", hi: "तमिलनाडु", en: "Tamil Nadu" },
  Karnataka: { mr: "कर्नाटक", hi: "कर्नाटक", en: "Karnataka" },
  Telangana: { mr: "तेलंगणा", hi: "तेलंगाना", en: "Telangana" },
  "Andhra Pradesh": { mr: "आंध्र प्रदेश", hi: "आंध्र प्रदेश", en: "Andhra Pradesh" },
  Gujarat: { mr: "गुजरात", hi: "गुजरात", en: "Gujarat" },
  "West Bengal": { mr: "पश्चिम बंगाल", hi: "पश्चिम बंगाल", en: "West Bengal" },
  Kerala: { mr: "केरळ", hi: "केरल", en: "Kerala" },
};
/** A state's name in the reader's language, where we have it. */
export const stateName = (state: string, lang: UiLang) => STATES[state]?.[lang] ?? state;
/** "Phaltan, Maharashtra", the way an address has it. In a city the part of it where a search starts: "Narhe, Pune". */
export const address = (town: { name: string; from: string; state: string }, lang: UiLang) =>
  town.from === town.name ? `${townName(town.name, lang)}, ${STATES[town.state]?.[lang] ?? town.state}` : `${townName(town.from, lang)}, ${townName(town.name, lang)}`;

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** How far a shop is by road. A place chosen anywhere only has the straight line × 1.3, so it says "about". */
export const roadKm = (lead: { road_km?: number | undefined; road_estimate?: boolean | undefined }, t: Translate) =>
  lead.road_km === undefined ? "" : lead.road_estimate ? t("km.about", { km: lead.road_km }) : `${lead.road_km} km`;

/** The language a run is held in. */
export const runLang = (state: { started: { buyer_lang: string } | null }): Speaks => {
  const lang = state.started?.buyer_lang.slice(0, 2);
  return isSpeaks(lang) ? lang : "en";
};

/** A verdict as the shop would say it. */
export const verdictIn = (answer: HasItem | "unsaid", lang: Speaks) => (isUiLang(lang) ? messages[lang] : null)?.[`verdict.${answer}`] ?? inSpeech(messages.en[`verdict.${answer}`], lang) ?? messages.en[`verdict.${answer}`];

/** A shop's name inside a sentence of the interface. On its own, use `ShopName`: it keeps the shop's script. */
export const shopName = (shop: { name: string; name_local?: string }, lang: UiLang) =>
  lang === "en" ? shop.name : shop.name_local ?? shop.name;
