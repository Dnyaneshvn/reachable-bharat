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

/** Town names arrive in Latin script. Only the towns on the baked map are translated. */
const TOWNS: Record<string, Record<UiLang, string>> = {
  Phaltan: { mr: "फलटण", hi: "फलटण", en: "Phaltan" },
  Baramati: { mr: "बारामती", hi: "बारामती", en: "Baramati" },
};
export const townName = (name: string, lang: UiLang) => TOWNS[name]?.[lang] ?? name;

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** The language a run is held in. */
export const runLang = (state: { started: { buyer_lang: string } | null }): Speaks => {
  const lang = state.started?.buyer_lang.slice(0, 2);
  return isSpeaks(lang) ? lang : "en";
};

/** A verdict as the shop would say it. */
export const verdictIn = (answer: HasItem, lang: Speaks) => (isUiLang(lang) ? messages[lang] : null)?.[`verdict.${answer}`] ?? inSpeech(messages.en[`verdict.${answer}`], lang) ?? messages.en[`verdict.${answer}`];

/** A shop's name inside a sentence of the interface. On its own, use `ShopName`: it keeps the shop's script. */
export const shopName = (shop: { name: string; name_local?: string }, lang: UiLang) =>
  lang === "en" ? shop.name : shop.name_local ?? shop.name;
