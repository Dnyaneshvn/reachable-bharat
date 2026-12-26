import { expect, test } from "vitest";
import { color, contrast } from "./tokens.ts";

test("text colours meet WCAG AA on the surface they are used on", () => {
  for (const text of ["ink-1", "ink-2", "ink-3", "sodium", "leaf"] as const) {
    expect(contrast(color[text], color["ink-900"]), text).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color[text], color["ink-800"]), text).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(color["ink-900"], color.sodium), "a button").toBeGreaterThanOrEqual(4.5);
});
