/** The thread down the landing page: its corners, and how far along it a reader has got. Pure. */
export interface Corner { x: number; y: number }

export interface Way {
  points: Corner[];
  /** How far along each point is, in pixels. */
  along: number[];
  /** How far down the page a reader must have got for the light to be there. Only ever grows. */
  cue: number[];
}

/** A line across the page has no height of its own, so the reader's next pixels pay for it: this many per pixel of line. */
const ACROSS = 0.25;

/** Rounds the corners, and works out both measures. */
export function plan(corners: readonly Corner[], radius: number): Way {
  const points: Corner[] = [corners[0]!];
  for (let i = 1; i < corners.length - 1; i++) {
    const [a, b, c] = [corners[i - 1]!, corners[i]!, corners[i + 1]!];
    const near = (to: Corner) => {
      const len = Math.hypot(to.x - b.x, to.y - b.y) || 1;
      const k = Math.min(radius, len / 2) / len;
      return { x: b.x + (to.x - b.x) * k, y: b.y + (to.y - b.y) * k };
    };
    const [from, to] = [near(a), near(c)];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const mix = (p: number, q: number, r: number) => (1 - t) ** 2 * p + 2 * t * (1 - t) * q + t * t * r;
      points.push({ x: mix(from.x, b.x, to.x), y: mix(from.y, b.y, to.y) });
    }
  }
  points.push(corners.at(-1)!);
  const along = [0];
  const cue = [points[0]!.y];
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1]!, points[i]!];
    // Straight down after a corner it is behind. It is level again here, and not only at the far end of the line.
    const level = p.y + (cue[i - 1]! - p.y) / 0.75;
    if (p.x === q.x && level > p.y + 1 && level < q.y - 1) points.splice(i, 0, { x: p.x, y: level });
    const to = points[i]!;
    const [dx, dy] = [Math.abs(to.x - p.x), Math.abs(to.y - p.y)];
    along.push(along[i - 1]! + Math.hypot(dx, dy));
    cue.push(Math.max(cue[i - 1]! + dx * ACROSS + dy * 0.25, to.y));
  }
  return { points, along, cue };
}

const lerp = (from: readonly number[], to: readonly number[], v: number): number => {
  if (v <= from[0]!) return to[0]!;
  const i = from.findIndex((f) => f >= v);
  if (i === -1) return to.at(-1)!;
  const [a, b] = [from[i - 1]!, from[i]!];
  return to[i - 1]! + (to[i]! - to[i - 1]!) * (b > a ? (v - a) / (b - a) : 1);
};

/** How far along the light is for a reader this far down. */
export const reached = (w: Way, down: number) => lerp(w.cue, w.along, down);

export const spot = (w: Way, along: number): Corner => ({
  x: lerp(w.along, w.points.map((p) => p.x), along),
  y: lerp(w.along, w.points.map((p) => p.y), along),
});

/** The way as separate pieces, so that moving the light repaints only the one it is on. */
export function pieces(w: Way, size = 700): { d: string; from: number; length: number }[] {
  const out: { d: string; from: number; length: number }[] = [];
  let first = 0;
  for (let i = 1; i < w.points.length; i++) {
    if (w.along[i]! - w.along[first]! < size && i < w.points.length - 1) continue;
    out.push({
      d: `M${w.points.slice(first, i + 1).map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}`,
      from: w.along[first]!, length: w.along[i]! - w.along[first]!,
    });
    first = i;
  }
  return out;
}
