import { expect, test } from "vitest";
import { SPEAKS } from "./index.ts";
import { PLACES, REGIONS, view, WHEEL } from "./where.ts";

test("every language has its turn on the wheel, once", () => {
  expect([...WHEEL].sort()).toEqual([...SPEAKS].sort());
  // Going past without choosing takes the last one.
  expect(WHEEL.at(-1)).toBe("en");
});

test("at each greeting the map is at its place, and only its land is lit", () => {
  for (const [i, l] of WHEEL.entries()) {
    const seen = view(WHEEL, i);
    expect(seen.lng).toBeCloseTo(PLACES[l].lng);
    expect(seen.zoom).toBeCloseTo(PLACES[l].zoom);
    expect(seen.lit).toEqual(REGIONS.map((r) => (r === l || l === "en" ? 1 : 0)));
  }
});

test("turning never jumps", () => {
  for (let t = 0; t < WHEEL.length - 1; t += 0.01) {
    const [a, b] = [view(WHEEL, t), view(WHEEL, t + 0.01)];
    expect(Math.hypot(a.lng - b.lng, a.lat - b.lat)).toBeLessThan(0.2);
    expect(Math.abs(a.zoom - b.zoom)).toBeLessThan(2);
  }
});
