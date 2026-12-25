import { expect, test } from "vitest";
import { FOLD, mark, sample } from "./index.ts";

const seeds = Array.from({ length: 2000 }, (_, i) => `shop-${i}`);

test("the same seed always gives the same path", async () => {
  // Pinned: a shop's mark must not change between builds or browsers. If you change the generator on
  // purpose, every shop's mark changes with it.
  expect(mark("shop-6").path).toMatchSnapshot();
  const first = mark("shop-1").path;
  const { vi } = await import("vitest");
  vi.resetModules();
  const fresh = await import("./index.ts");
  expect(fresh.mark("shop-1")).not.toBe(mark("shop-1"));
  expect(fresh.mark("shop-1").path).toBe(first);
});

test("different shops get different marks", () => {
  expect(new Set(seeds.map((s) => mark(s).path)).size).toBe(seeds.length);
});

test("three to six rings, no profile twice in a row", () => {
  for (const { rings } of seeds.map(mark)) {
    expect(rings.length).toBeGreaterThanOrEqual(3);
    expect(rings.length).toBeLessThanOrEqual(6);
    rings.forEach((r, i) => expect(r).not.toBe(rings[i + 1]));
  }
});

test("eight-fold, open strokes, inside the circle", () => {
  for (const { strokes, path } of seeds.slice(0, 300).map(mark)) {
    expect(path).not.toMatch(/z/i);
    for (const { turns } of strokes) {
      expect(turns).toHaveLength(FOLD);
      const [start, , , end] = turns[0]!;
      expect(Math.hypot(start[0] - end[0], start[1] - end[1])).toBeGreaterThan(0.01);
      const reach = turns.map((t) => Math.max(...sample(t, 12).map((p) => Math.hypot(p[0], p[1]))));
      for (const r of reach) {
        expect(r).toBeLessThanOrEqual(1.02);
        expect(r).toBeCloseTo(reach[0]!, 6);
      }
    }
  }
});
