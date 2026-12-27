import { expect, test } from "vitest";
import { heroAsk, onScreen } from "./hero-ask.ts";

test.each([
  // The two on the first screen, as their recordings ask for them.
  ["750 watt drill machine, Narhe", "750 watt drill machine", "narhe", null, "drill"],
  ["750 वॅट ड्रिल मशीन, नऱ्हे", "750 वॅट ड्रिल मशीन", "narhe", null, "drill"],
  ["9 watt LED bulb, Narhe", "9 watt LED bulb", "narhe", null, "bulb"],
  ["9 वॅटचा एलईडी बल्ब", "9 वॅटचा एलईडी बल्ब", "narhe", null, "bulb"],
  ["drill machine in Katraj", "drill machine", "katraj", null, "drill"],
  ["कात्रजमध्ये ड्रिल मशीन", "ड्रिल मशीन", "katraj", null, "drill"],
  ["Katraj, Pune: drill", "drill", "katraj", null, "drill"],
  ["drill, Pune", "drill", "narhe", null, "drill"],
  ["पुण्यात ड्रिल", "ड्रिल", "narhe", null, "drill"],
  ["नर्हे में बल्ब", "बल्ब", "narhe", null, "bulb"],
  // The bulb was found in Narhe; nothing was recorded about Katraj.
  ["LED bulb, Katraj", "LED bulb", "katraj", null, null],
  // Phaltan is still there, on its own replays.
  ["Double-bed mosquito net, Phaltan", "Double-bed mosquito net", "phaltan", null, "net"],
  ["बारामती में वॉकर", "वॉकर", "baramati", null, "walker"],
  ["गीझर एलिमेंट, फलटण", "गीझर एलिमेंट", "phaltan", null, "geyser"],
  ["mosquito net", "mosquito net", "narhe", null, null],
  // Anything else is a live search.
  ["pressure cooker gasket, Satara", "pressure cooker gasket", "narhe", "Satara", null],
  ["walker in Nashik", "walker", "narhe", "Nashik", null],
  ["shoes, size 8", "shoes, size 8", "narhe", null, null],
  ["cotton in white", "cotton in white", "narhe", null, null],
  ["", "", "narhe", null, null],
])("%s", (text, item, place, unknown, plays) => {
  expect(heroAsk(text)).toEqual({ item, place, unknown, plays });
});

test("only the Pune two play on the first screen", () => {
  expect(["bulb", "drill", "net", "walker", "geyser", null].filter((p) => onScreen(p as never))).toEqual(["bulb", "drill"]);
});
