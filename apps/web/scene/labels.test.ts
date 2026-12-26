import { expect, test } from "vitest";
import { arrange, type Layout, type Point, type Size } from "./labels.ts";

const mark = { rx: 42, ry: 32 };
const line = (a: Point, b: Point) => Array.from({ length: 49 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 48, y: a.y + ((b.y - a.y) * i) / 48 }));
const name = { w: 105, h: 18 };

// Suyog, Tanmay and Shinde as they sit on the landing page.
const suyog = { id: "suyog", x: 555, y: 470, state: "no" as const };
const tanmay = { id: "tanmay", x: 595, y: 430, state: "no" as const };
const shinde = { id: "shinde", x: 690, y: 290, state: "yes" as const };
const layout: Layout = {
  w: 1440, h: 900, mark, origin: { x: 330, y: 370 }, shops: [suyog, tanmay, shinde], places: [],
  threads: [
    { id: "call", kind: "call", points: line({ x: 330, y: 370 }, shinde), drawn: true },
    { id: "ref", kind: "referral", points: line(suyog, shinde), drawn: true },
  ],
};
const sizes = new Map<string, Size>([["suyog", name], ["tanmay", name], ["shinde", name], ["origin", { w: 30, h: 18 }], ["ref", { w: 58, h: 26 }]]);

const coversMark = (at: Point, { w, h }: Size) => layout.shops.some((s) => {
  const dx = Math.max(0, Math.abs(at.x - s.x) - w / 2) / mark.rx;
  const dy = Math.max(0, Math.abs(at.y - s.y) - h / 2) / mark.ry;
  return dx * dx + dy * dy < 1;
});

test("no name covers a mark or another name", () => {
  const placed = [...arrange(layout, sizes, new Map())].flatMap(([id, at]) => (at ? [{ at, size: sizes.get(id)! }] : []));
  expect(placed.length).toBe(5);
  for (const [i, a] of placed.entries()) {
    expect(coversMark(a.at, a.size)).toBe(false);
    for (const b of placed.slice(i + 1)) {
      expect(Math.abs(a.at.x - b.at.x) >= (a.size.w + b.size.w) / 2 || Math.abs(a.at.y - b.at.y) >= (a.size.h + b.size.h) / 2).toBe(true);
    }
  }
});

test("the referral's word sits on the referral's own thread", () => {
  const at = arrange(layout, sizes, new Map()).get("ref")!;
  expect(layout.threads[1]!.points).toContainEqual(at);
});

test("with no room, a tried shop's name goes before the one that has it", () => {
  const crowd = { ...layout, w: 200, h: 105, shops: [{ ...shinde, x: 100, y: 45 }, { ...suyog, x: 100, y: 60 }], threads: [] };
  const placed = arrange(crowd, sizes, new Map());
  expect(placed.get("shinde")).not.toBeNull();
  expect(placed.get("suyog")).toBeNull();
});

test("a name moves off a long thread that has few points", () => {
  const road = { ...layout, shops: [{ ...shinde, x: 700, y: 400 }], threads: [{ id: "call", kind: "call" as const, points: [{ x: 700, y: 3000 }, { x: 700, y: 400 }], drawn: true }] };
  expect(arrange(road, sizes, new Map()).get("shinde")!.y).toBeLessThan(400);
});

test("names stay clear of what lies over the map", () => {
  const under = arrange(layout, sizes, new Map()).get("shinde")!;
  const at = arrange(layout, sizes, new Map(), [{ ...under, w: 400, h: 20 }]).get("shinde")!;
  expect(Math.abs(at.y - under.y)).toBeGreaterThanOrEqual(19);
});

test("a name keeps its spot through small camera moves", () => {
  const before = new Map<string, number>();
  arrange(layout, sizes, before);
  const first = new Map(before);
  for (let i = 1; i <= 6; i++) arrange({ ...layout, shops: layout.shops.map((s) => ({ ...s, x: s.x + i * 0.5 })) }, sizes, before);
  expect(before).toEqual(first);
});

test("a name steps further out when threads take every spot beside its mark", () => {
  const shop = { ...tanmay, x: 700, y: 450 };
  const across = (id: string, a: Point, b: Point) => ({ id, kind: "call" as const, points: line(a, b), drawn: true });
  // Two streets past the mark, close above and close below it.
  const streets = [across("above", { x: 300, y: 408 }, { x: 1100, y: 408 }), across("below", { x: 300, y: 492 }, { x: 1100, y: 492 }), across("through", { x: 300, y: 450 }, { x: 1100, y: 450 })];
  const at = arrange({ ...layout, shops: [shop], threads: streets }, sizes, new Map()).get("tanmay")!;
  for (const y of [408, 450, 492]) expect(Math.abs(at.y - y)).toBeGreaterThan(name.h / 2);
});

test("the parts of a city keep their order, and the one being asked about is always named", () => {
  const areas = [{ id: "north", x: 700, y: 300, town: false, area: true, asked: true }, { id: "south", x: 705, y: 350, town: false, area: true }];
  const at = arrange({ ...layout, places: areas }, new Map([...sizes, ["north", name], ["south", name]]), new Map());
  expect(at.get("north")).toBeTruthy();
  const [north, south] = [at.get("north"), at.get("south")];
  if (south) expect(north!.y).toBeLessThan(south.y);
});

test("only the newest thread between shops carries the word", () => {
  const arc = (id: string, y: number) => ({ id, kind: "referral" as const, points: line({ x: 300, y }, { x: 900, y }), drawn: true });
  const at = arrange({ ...layout, shops: [], threads: [arc("r-1", 200), arc("r-2", 500)] }, new Map([["r-1", name], ["r-2", name]]), new Map());
  expect([at.get("r-1") ?? null, at.get("r-2") ?? null]).toEqual([null, expect.anything()]);
});
