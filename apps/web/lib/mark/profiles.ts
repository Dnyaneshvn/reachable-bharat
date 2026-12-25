import type { Random } from "./random.ts";

export type Point = readonly [x: number, y: number];
/** A cubic Bézier: start, two controls, end. */
export type Cubic = readonly [Point, Point, Point, Point];

export const FOLD = 8;
const SECTOR = (2 * Math.PI) / FOLD;

/** `a` runs 0 to 1 across one of the eight sectors. */
const at = (r: number, a: number): Point => {
  const t = a * SECTOR - Math.PI / 2;
  return [r * Math.cos(t), r * Math.sin(t)];
};

/** A compass arc about the centre. */
function arc(r: number, a0: number, a1: number): Cubic {
  const k = (4 / 3) * Math.tan(((a1 - a0) * SECTOR) / 4);
  const [p, q] = [at(r, a0), at(r, a1)];
  return [p, [p[0] - k * p[1], p[1] + k * p[0]], [q[0] + k * q[1], q[1] - k * q[0]], q];
}

const curve = (r0: number, a0: number, r1: number, a1: number, r2: number, a2: number, r3: number, a3: number): Cubic =>
  [at(r0, a0), at(r1, a1), at(r2, a2), at(r3, a3)];

/**
 * One ring's strokes for a single sector, between radii `lo` and `hi`. Every stroke is open: petals don't
 * meet at the tip and arcs don't join up. The gaps are what make it read as drawn, not stamped out.
 */
export type Profile = (lo: number, hi: number, rnd: Random) => Cubic[];

export const PROFILES = {
  arcs(lo, hi, rnd) {
    const reach = rnd.between(0.3, 0.43);
    const outer = arc(hi - (hi - lo) * 0.2, 0.5 - reach, 0.5 + reach);
    if (rnd.next() < 0.45) return [outer];
    const inner = reach * rnd.between(0.4, 0.75);
    return [outer, arc(lo + (hi - lo) * 0.35, 0.5 - inner, 0.5 + inner)];
  },

  petals(lo, hi, rnd) {
    const w = rnd.between(0.26, 0.42);
    const belly = rnd.between(0.35, 0.7);
    const mid = lo + (hi - lo) * belly;
    const gap = 0.035;
    return [
      curve(lo, 0.5 - w * 0.55, mid, 0.5 - w * 1.35, hi - (hi - lo) * 0.18, 0.5 - w * 0.5, hi, 0.5 - gap),
      curve(lo, 0.5 + w * 0.55, mid, 0.5 + w * 1.35, hi - (hi - lo) * 0.18, 0.5 + w * 0.5, hi, 0.5 + gap),
    ];
  },

  scallops(lo, hi, rnd) {
    const inset = rnd.between(0.03, 0.09);
    const lift = hi + (hi - lo) * 0.3;
    const out = [curve(lo, inset, lift, 0.16, lift, 0.84, lo, 1 - inset)];
    if (rnd.next() < 0.5) {
      const l2 = lo + (hi - lo) * 0.72;
      out.push(curve(lo, 0.25, l2, 0.32, l2, 0.68, lo, 0.75));
    }
    return out;
  },

  cusps(lo, hi, rnd) {
    const inset = rnd.between(0.04, 0.1);
    const dip = lo - (hi - lo) * 0.3;
    return [curve(hi, inset, dip, 0.24, dip, 0.76, hi, 1 - inset)];
  },

  /** Two waves half a sector apart, crossing like a woven border. */
  weave(lo, hi) {
    return [
      curve(lo, 0.04, lo, 0.28, hi, 0.24, hi, 0.5),
      curve(hi, 0.54, hi, 0.76, lo, 0.72, lo, 0.96),
      curve(hi, 0.04, hi, 0.28, lo, 0.24, lo, 0.46),
      curve(lo, 0.5, lo, 0.76, hi, 0.72, hi, 0.96),
    ];
  },

  /** A kolam loop: the line goes out, crosses itself and comes back. */
  loops(lo, hi, rnd) {
    const w = rnd.between(0.12, 0.2);
    const throwTo = hi + (hi - lo) * 0.36;
    const swing = rnd.between(0.42, 0.6);
    return [curve(lo, 0.5 - w, throwTo, 0.5 + swing, throwTo, 0.5 - swing, lo, 0.5 + w)];
  },

  spokes(lo, hi, rnd) {
    const n = rnd.pick([1, 2, 3]);
    const pad = (hi - lo) * 0.14;
    return Array.from({ length: n }, (_, i) => {
      const a = 0.5 + (i - (n - 1) / 2) * 0.17;
      const top = hi - pad - Math.abs(i - (n - 1) / 2) * (hi - lo) * 0.22;
      return curve(lo + pad, a, lo + (top - lo) / 3 + pad, a, top - (top - lo) / 3, a, top, a);
    });
  },

  /** Two arcs leaning over each other, like the cut of a shutter's lattice. */
  lattice(lo, hi, rnd) {
    const lean = rnd.between(0.3, 0.44);
    const mid = (lo + hi) / 2;
    return [
      curve(lo, 0.5 - lean, mid, 0.5 - lean * 0.9, hi, 0.5 + lean * 0.1, hi, 0.5 + lean),
      curve(lo, 0.5 + lean, mid, 0.5 + lean * 0.9, hi, 0.5 - lean * 0.1, hi, 0.5 - lean),
    ];
  },
} satisfies Record<string, Profile>;

export type ProfileName = keyof typeof PROFILES;
export const PROFILE_NAMES = Object.keys(PROFILES) as ProfileName[];
/** Profiles that give the mark a clear edge. The last ring is always one of these. */
export const EDGE_PROFILES: readonly ProfileName[] = ["scallops", "arcs", "petals", "cusps"];
