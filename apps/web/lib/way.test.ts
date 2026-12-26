import { expect, test } from "vitest";
import { pieces, plan, reached, spot } from "./way.ts";

const way = plan([{ x: 900, y: 0 }, { x: 900, y: 100 }, { x: 40, y: 100 }, { x: 40, y: 2000 }, { x: 1400, y: 2000 }, { x: 1400, y: 2100 }], 24);

test("the light only goes forward as the reader goes down, and never jumps", () => {
  for (let y = -200; y < 2600; y += 4) {
    const step = reached(way, y + 4) - reached(way, y);
    expect(step).toBeGreaterThanOrEqual(0);
    // After a corner it catches up, at no more than about four times the pace of the hand.
    expect(step).toBeLessThan(17);
  }
  expect(reached(way, -1)).toBe(0);
  expect(reached(way, 9999)).toBe(way.along.at(-1));
});

test("on a long way down it keeps level with the reader", () => {
  expect(spot(way, reached(way, 900)).y).toBeCloseTo(900);
  expect(spot(way, reached(way, 1900)).y).toBeCloseTo(1900);
});

test("the pieces join up", () => {
  const all = pieces(way);
  expect(all.reduce((sum, p) => sum + p.length, 0)).toBeCloseTo(way.along.at(-1)!);
  for (const [i, p] of all.entries()) expect(p.from).toBeCloseTo(i ? all[i - 1]!.from + all[i - 1]!.length : 0);
});
