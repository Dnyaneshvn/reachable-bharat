/** The way down: from all of India to one town, as a function of time alone. Pure, so any frame can be drawn again. */
import { M_PER_DEG_LAT, M_PER_DEG_LNG, ORIGIN } from "@/lib/map/project.ts";

/** Seconds from orbit to the street. */
export const FALL_S = 6;

/** What the camera is doing. The point it looks at in metres from Phaltan, and its distance from there. */
export interface Pose {
  x: number;
  z: number;
  distance: number;
  pitch: number;
  yaw: number;
  /** The looked-at point, off the middle of the screen, in parts of its size. */
  ox: number;
  oy: number;
}

const rad = Math.PI / 180;
const over = (lng: number, lat: number, rest: Omit<Pose, "x" | "z">): Pose =>
  ({ x: (lng - ORIGIN.lng) * M_PER_DEG_LNG, z: -(lat - ORIGIN.lat) * M_PER_DEG_LAT, ...rest });
/** The first picture. A phone is narrow, so it has to stand further off to get the whole country in. */
const START = {
  wide: over(80.2, 20.4, { distance: 6.3e6, pitch: 47 * rad, yaw: 5 * rad, ox: 0.13, oy: 0.03 }),
  tall: over(80.4, 20.6, { distance: 1.36e7, pitch: 56 * rad, yaw: 4 * rad, ox: 0.02, oy: -0.16 }),
};
/** The same country as a place to stay (`/app`): in the middle of what its page leaves free. */
const REST = {
  wide: over(80.6, 20.8, { distance: 7.6e6, pitch: 54 * rad, yaw: 0, ox: -0.165, oy: 0.01 }),
  tall: over(80.6, 21, { distance: 1.42e7, pitch: 60 * rad, yaw: 0, ox: 0, oy: -0.17 }),
};
/** One sway there and back, in seconds. There is only a picture of this side of the Earth, so it can't go round. */
const SWAY_S = 96;

/** Above India, turning slowly, `seconds` after it began. `home`: the chosen town, which it faces a little. */
export function orbitPose(seconds: number, home: { x: number; z: number }, aspect: number): Pose {
  const rest = REST[aspect < 1 ? "tall" : "wide"];
  const turn = Math.sin((seconds / SWAY_S) * 2 * Math.PI);
  return { ...rest, x: rest.x + home.x * 0.6 - turn * 2.4e5, z: rest.z + home.z * 0.6, yaw: rest.yaw + turn * 15 * rad };
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** 0 in orbit, 1 on arrival. A slow drift first, then the drop, and a long settling. */
export function fallen(seconds: number): number {
  const t = clamp(seconds / FALL_S);
  return 0.93 * smooth(Math.min(1, t * 1.06)) + 0.07 * t * t * (3 - 2 * t);
}

/** 0 at `a`, 1 at `b`, even in the logarithm: altitudes are felt as ratios. */
export const between = (v: number, a: number, b: number) => {
  const t = clamp(Math.log(v / a) / Math.log(b / a));
  return t * t * (3 - 2 * t);
};

/** Where the camera is after `seconds`, on its way to `end`. */
export function fallPose(seconds: number, end: Pose, aspect: number, start: Pose = START[aspect < 1 ? "tall" : "wide"]): Pose {
  const k = fallen(seconds);
  // The logarithm of the height goes evenly, so no part of the way is a rush or a wait.
  const distance = Math.exp(Math.log(start.distance) + (Math.log(end.distance) - Math.log(start.distance)) * k);
  // The town slides into place a little faster than it grows: a dive, and not a zoom.
  const away = clamp((distance - end.distance) / (start.distance - end.distance)) ** 1.22;
  const mix = (a: number, b: number) => a + (b - a) * smooth(k);
  return {
    x: end.x + (start.x - end.x) * away,
    z: end.z + (start.z - end.z) * away,
    distance,
    pitch: mix(start.pitch, end.pitch),
    yaw: mix(start.yaw, end.yaw),
    ox: mix(start.ox, end.ox),
    oy: mix(start.oy, end.oy),
  };
}
