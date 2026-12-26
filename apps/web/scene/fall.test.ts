import { expect, test } from "vitest";
import { FALL_S, fallPose, type Pose } from "./fall.ts";

const end: Pose = { x: 300, z: -150, distance: 3400, pitch: 0.87, yaw: -0.28, ox: 0.18, oy: -0.15 };
const at = (s: number) => fallPose(s, end, 1.6);

test("ends exactly where the live camera takes over", () => {
  const last = at(FALL_S);
  for (const k of Object.keys(end) as (keyof Pose)[]) expect(last[k], k).toBeCloseTo(end[k], 6);
  expect(at(99)).toEqual(last);
});

test("only ever goes down, and never faster than a halving in a quarter of a second", () => {
  for (let s = 0; s < FALL_S; s += 1 / 60) {
    const [a, b] = [at(s).distance, at(s + 1 / 60).distance];
    expect(b).toBeLessThanOrEqual(a);
    expect(a / b).toBeLessThan(2 ** (4 / 60));
  }
});

test("is over Phaltan before the streets are drawn, so the lights and the streets line up", () => {
  for (let s = 0; s < FALL_S; s += 0.05) {
    const p = at(s);
    // Half the height of the picture is a quarter of the distance. The town is well inside that.
    if (p.distance < 150_000) expect(Math.hypot(p.x - end.x, p.z - end.z) / p.distance).toBeLessThan(0.09);
  }
});
