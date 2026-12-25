import { expect, test } from "vitest";
import { messages, translator, UI_LANGS } from "./index.ts";

const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test("every language has every string, with the same slots", () => {
  for (const lang of UI_LANGS) {
    expect(Object.keys(messages[lang]).sort()).toEqual(Object.keys(messages.en).sort());
    for (const [key, text] of Object.entries(messages[lang])) {
      expect(text.trim(), `${lang} ${key}`).not.toBe("");
      expect(slots(text), `${lang} ${key}`).toEqual(slots(messages.en[key as keyof typeof messages.en]));
    }
  }
});

test("counts pick the right form", () => {
  const t = translator("en");
  expect(t.count("gate.ask", 1, { to: "Baramati" })).toBe("1 shop in Baramati was suggested. Call it?");
  expect(t.count("gate.ask", 2, { to: "Baramati" })).toBe("2 shops in Baramati were suggested. Call them?");
});
