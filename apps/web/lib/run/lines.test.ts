import { expect, test } from "vitest";
import { testLines } from "./lines.ts";

test("the landing quotes the test calls word for word, and its verdicts are theirs", async () => {
  const l = await testLines();
  expect(l.mixed).toMatchObject({ speaker: "shop", text: "हो, आहे ना? double bed-ची आहे, chain-ची." });
  expect(l.numbers.map((n) => n.speaker)).toEqual(["shop", "agent", "shop"]);
  expect(l.noVerdict.has_item).toBe("no");
  expect(l.silentVerdict).toMatchObject({ has_item: "unknown", p_yes: null });
});
