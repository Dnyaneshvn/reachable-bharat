import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { TownData } from "@/lib/map/load.ts";
import { Roads } from "./route.ts";

const long = (way: { x: number; z: number }[]) => way.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - way[i]!.x, p.z - way[i]!.z), 0);

test("goes round by the streets, not across the block", () => {
  // A square of streets, 100 m a side, with only three sides built, and a lane that joins nothing.
  const net = new Roads({ unit: 1, roads: [[3, 0, 0, 0, 100, 100, 0, 0, -100], [4, 400, 400, 10, 0]] });
  const way = net.route({ x: 0, z: 0 }, { x: 100, z: 0 })!;
  expect(way[0]).toEqual({ x: 0, z: 0 });
  expect(way.at(-1)).toEqual({ x: 100, z: 0 });
  expect(long(way)).toBeGreaterThan(280);
  // It leaves the streets where they end, and doesn't start from the lane.
  expect(net.route({ x: 0, z: 0 }, { x: 405, z: -400 })!.slice(0, -1).every((p) => p.x < 110)).toBe(true);
});

test("Phaltan's streets are joined up: every call finds a way that isn't absurd", () => {
  const town = JSON.parse(readFileSync(new URL("../public/map/phaltan.json", import.meta.url), "utf8")) as TownData;
  const net = new Roads(town);
  for (const to of [{ x: 600, z: 200 }, { x: -500, z: -400 }, { x: 900, z: -500 }, { x: 100, z: 700 }]) {
    const way = net.route({ x: 0, z: 0 }, to)!;
    expect(long(way) / Math.hypot(to.x, to.z)).toBeLessThan(2.2);
  }
});
