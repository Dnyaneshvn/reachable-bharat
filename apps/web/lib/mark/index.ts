/** The shop mark: a line-only, eight-fold figure drawn from the shop's id (docs/DESIGN.md, "Shop marks"). */
import { EDGE_PROFILES, FOLD, PROFILE_NAMES, PROFILES, type Cubic, type Point, type ProfileName } from "./profiles.ts";
import { random } from "./random.ts";

export { FOLD, type Cubic, type Point };

export interface MarkStroke {
  ring: number;
  /** The same stroke in each of the eight sectors, in drawing order. */
  turns: Cubic[];
  /** All eight turns as one SVG path. */
  d: string;
  /** The first half of the turns: as far as the mark gets for a shop we never reached. */
  half: string;
  /** The other half. */
  rest: string;
  /** One dash plus one gap, when this stroke is drawn dashed. 0 if it is too short to cut and stays whole. */
  period: number;
  /** In the small version of an unfinished mark: the same, with longer dashes. Null if the stroke is left out of it. */
  sketch: { period: number } | null;
}

/** How much of a period is dash. */
export const DASH = 0.7;
/** Strokes shorter than this turn into crumbs when cut, and the shape is lost. */
const CUT_FROM = 0.3;
const SKETCH_CUT_FROM = 0.5;

export interface Mark {
  seed: string;
  rings: ProfileName[];
  /** Innermost first. Coordinates are in a circle of radius 1. */
  strokes: MarkStroke[];
  /** Everything, as one SVG path. */
  path: string;
}

const cache = new Map<string, Mark>();

export function mark(seed: string): Mark {
  let made = cache.get(seed);
  if (!made) cache.set(seed, (made = draw(seed)));
  return made;
}

function draw(seed: string): Mark {
  const rnd = random(seed);
  const count = rnd.int(3, 6);

  const rings: ProfileName[] = [];
  for (let i = 0; i < count; i++) {
    const from = (i === count - 1 ? EDGE_PROFILES : PROFILE_NAMES).filter((p) => p !== rings[i - 1]);
    rings.push(rnd.pick(from));
  }

  // Outer rings are wider, as they are when you open a compass step by step.
  const widths = rings.map((_, i) => rnd.between(0.75, 1.35) * (1 + i * 0.12));
  const total = widths.reduce((a, b) => a + b, 0);
  const hub = rnd.between(0.12, 0.2);
  const gutter = 0.022;

  const strokes: MarkStroke[] = [];
  let lo = hub;
  rings.forEach((name, ring) => {
    const hi = lo + ((0.97 - hub) * widths[ring]!) / total;
    const shift = rnd.next() < 0.5 ? 0.5 : 0;
    for (const base of PROFILES[name](lo + gutter, hi - gutter, rnd)) {
      const turns = Array.from({ length: FOLD }, (_, k) => rotate(base, k + shift));
      strokes.push({ ring, turns, d: toPath(turns), half: toPath(turns.slice(0, FOLD / 2)), rest: toPath(turns.slice(FOLD / 2)), period: period(base, 0.26, CUT_FROM), sketch: null });
    }
    lo = hi;
  });

  // Dashed and small, a whole mark turns to noise. The edge ring gives the outline, and one ring well inside it the
  // pattern; that is enough to know the shop by.
  const longest = (ring: number) => Math.max(...strokes.filter((s) => s.ring === ring).map((s) => length(s.turns[0]!)));
  const inside = rings.map((_, i) => i).slice(0, Math.max(1, count - 2));
  const inner = inside.reduce((a, b) => (longest(b) >= longest(a) ? b : a));
  for (const s of strokes) {
    if (s.ring !== count - 1 && s.ring !== inner) continue;
    if (length(s.turns[0]!) >= longest(s.ring) * 0.6) s.sketch = { period: period(s.turns[0]!, 0.42, SKETCH_CUT_FROM) };
  }

  return { seed, rings, strokes, path: strokes.map((s) => s.d).join("") };
}

/** Fits whole dashes to the stroke, so it starts and ends on one. */
function period(c: Cubic, about: number, cutFrom: number): number {
  const long = length(c);
  if (long < cutFrom) return 0;
  return long / (Math.max(2, Math.round(long / about)) - (1 - DASH));
}

function length(c: Cubic): number {
  const points = sample(c, 24);
  return points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]), 0);
}

function rotate(c: Cubic, sectors: number): Cubic {
  const t = (sectors * 2 * Math.PI) / FOLD;
  const [cos, sin] = [Math.cos(t), Math.sin(t)];
  return c.map(([x, y]): Point => [x * cos - y * sin, x * sin + y * cos]) as unknown as Cubic;
}

/** Three decimals: a hundredth of a pixel at the sizes we draw, and no trailing float noise between engines. */
const num = (v: number) => String(Math.round(v * 1000) / 1000 || 0);
const pt = (p: Point) => `${num(p[0])} ${num(p[1])}`;
const toPath = (cubics: Cubic[]) => cubics.map(([a, b, c, d]) => `M${pt(a)}C${pt(b)} ${pt(c)} ${pt(d)}`).join("");

/** Points along one stroke, for the WebGL town. */
export function sample([a, b, c, d]: Cubic, steps: number): Point[] {
  return Array.from({ length: steps + 1 }, (_, i): Point => {
    const t = i / steps;
    const u = 1 - t;
    const [w0, w1, w2, w3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [
      w0 * a[0] + w1 * b[0] + w2 * c[0] + w3 * d[0],
      w0 * a[1] + w1 * b[1] + w2 * c[1] + w3 * d[1],
    ];
  });
}
