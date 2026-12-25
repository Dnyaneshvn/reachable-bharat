import { expect, test } from "vitest";
import { color, contrast } from "./tokens.ts";

test("text colours meet WCAG AA on the surface they are used on", () => {
  for (const text of ["ink-300", "paper", "sodium", "leaf"] as const) {
    expect(contrast(color[text], color["ink-900"]), text).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color[text], color["ink-800"]), text).toBeGreaterThanOrEqual(4.5);
  }
  for (const text of ["carbon", "ink-900", "ink-400", "leaf-ink"] as const) {
    expect(contrast(color[text], color.paper), text).toBeGreaterThanOrEqual(4.5);
  }
  // Only ever used for the stamp: large type and lines, where AA asks for 3:1.
  expect(contrast(color.kumkum, color.paper)).toBeGreaterThanOrEqual(3);
});
