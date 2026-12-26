import { expect, test } from "vitest";
import { match } from "./match.ts";

test.each([
  ["Double-bed mosquito net, Phaltan", "Double-bed mosquito net", "phaltan", null, "net"],
  ["mosquito net", "mosquito net", "phaltan", null, "net"],
  ["डबल बेड मच्छरदाणी, फलटण", "डबल बेड मच्छरदाणी", "phaltan", null, "net"],
  ["फलटणमध्ये मच्छरदाणी", "मच्छरदाणी", "phaltan", null, "net"],
  ["बारामती में वॉकर", "वॉकर", "baramati", null, "walker"],
  ["walker in Baramati", "walker", "baramati", null, "walker"],
  ["Mosquito net, Baramati", "Mosquito net", "baramati", null, null],
  ["गीझर एलिमेंट, फलटण", "गीझर एलिमेंट", "phaltan", null, "geyser"],
  ["pressure cooker gasket, Satara", "pressure cooker gasket", "phaltan", "Satara", null],
  ["walker in Pune", "walker", "phaltan", "Pune", "walker"],
  ["shoes, size 8", "shoes, size 8", "phaltan", null, null],
  ["internet cable", "internet cable", "phaltan", null, null],
  ["cotton in white", "cotton in white", "phaltan", null, null],
  ["", "", "phaltan", null, null],
])("%s", (text, item, town, unknown, plays) => {
  expect(match(text)).toEqual({ item, town, unknown, plays });
});
