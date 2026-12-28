/** Where the names go on the map: beside their marks, never over a mark or another name. Pure. */
import type { ShopState } from "@reachable/run";

export interface Point { x: number; y: number }
export interface Size { w: number; h: number }
/** By its centre. */
export type Box = Point & Size;

/** What is on screen this frame, in CSS pixels. */
export interface Layout extends Size {
  /** A mark's radius across and, because it lies on the ground, up and down. */
  mark: { rx: number; ry: number };
  origin: Point;
  shops: (Point & { id: string; state: ShopState; preview?: boolean; approx?: boolean })[];
  threads: { id: string; kind: "call" | "referral"; points: Point[]; drawn: boolean }[];
  places: (Point & { id: string; town: boolean; area?: boolean | undefined; asked?: boolean })[];
}

interface Label {
  id: string;
  /** Lower goes first and keeps its place. */
  rank: number;
  /** Shown even when every spot collides. The others are left out. */
  keep: boolean;
  /** Centres to try, best first. */
  spots: Point[];
  /** The thread it belongs to, and may lie on. */
  own?: string;
}

/** The chosen spot per label, so a name doesn't hop back and forth while the camera moves. */
export type Before = Map<string, number>;

const GAP = 5;
const OUT = 13;
const DOT = 4;
/** The dashed circle that stands for "somewhere here" (TownView.module.css). */
const ROUGH = 15;
const COLLIDES = 1000;
/** A thread through a name makes it hard to read. Every other spot is better, but no name is worse. */
const CROSSED = 80;
const LATER_SPOT = 3;
const STAY = 8;

const radii = (s: Layout["shops"][number], mark: Layout["mark"]) => {
  // A ringing shop is about to get its mark, and until then has rings: its name keeps clear from the start.
  if (s.preview || s.state !== "unreached") return mark;
  const r = s.approx ? ROUGH : DOT;
  return { rx: r, ry: r };
};
const tried = (s: ShopState) => s !== "unreached" && s !== "dialing";

function around(at: Point, { rx, ry }: { rx: number; ry: number }, { w, h }: Size): Point[] {
  const [dx, dy] = [rx + GAP + w / 2, ry + GAP + h / 2];
  const [sx, sy] = [rx * 0.7 + GAP + w / 2, ry * 0.7 + GAP + h / 2];
  const close = [[0, dy], [0, -dy], [dx, 0], [-dx, 0], [sx, sy], [-sx, sy], [sx, -sy], [-sx, -sy]];
  // A step further out, for when threads take all of those. Near enough to still be this mark's name.
  const [fx, fy] = [w * 0.42, dy + OUT];
  const far = [[0, fy], [0, -fy], [dx + OUT, 0], [-dx - OUT, 0], [fx, fy], [-fx, fy], [fx, -fy], [-fx, -fy]];
  return [...close, ...far].map(([x, y]) => ({ x: at.x + x!, y: at.y + y! }));
}

function labels(l: Layout, sizes: ReadonlyMap<string, Size>): Label[] {
  const dot = { rx: DOT, ry: DOT };
  const out: Label[] = [];
  const add = (id: string, rest: (size: Size) => Omit<Label, "id">) => {
    const size = sizes.get(id);
    if (size) out.push({ id, ...rest(size) });
  };
  for (const s of l.shops) {
    const main = s.state === "yes" || s.state === "connected" || s.state === "dialing";
    add(s.id, (size) => ({
      rank: main ? 0 : tried(s.state) ? 3 : 4,
      keep: main,
      spots: around(s, radii(s, l.mark), size),
    }));
  }
  // One word on the map, at the newest: four of them hide what they explain. The list says it for each shop.
  const t = l.threads.findLast((t) => t.kind === "referral" && t.drawn && t.points.length > 0);
  if (t) {
    // First, because it can only slide along its line while names can go round their mark. On that line, as near the middle as the marks at either end allow.
    const last = t.points.length - 1;
    const order = [0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65, 0.3, 0.7, 0.25, 0.75];
    add(t.id, () => ({ rank: -1, keep: true, own: t.id, spots: order.map((k) => t.points[Math.round(k * last)]!) }));
  }
  // A shop can stand on the same spot, so there are places outside a mark too.
  add("origin", (size) => {
    const [below, above, right, left, ...corners] = around(l.origin, dot, size) as [Point, Point, Point, Point, ...Point[]];
    return { rank: 2, keep: true, spots: [right, left, below, above, ...corners, ...around(l.origin, l.mark, size)] };
  });
  for (const p of l.places) {
    add(p.id, () => ({
      // The one the buyer is asked about goes before the shops around it.
      rank: p.town ? 2 : p.asked ? 1 : 5,
      keep: p.town || Boolean(p.asked),
      // Part of a city: its name can move a little, but not so far that two of them change places. A village is a point.
      spots: (p.town ? [0, -60, 60, -90, 90] : p.area ? [0, -14, 14, -26, 26] : [0]).map((dy) => ({ x: p.x, y: p.y + dy })),
    }));
  }
  return out.sort((a, b) => a.rank - b.rank);
}

/**
 * Whether a thread passes through a box. Pieces and not points: on a long road the points are far apart. This runs
 * for every spot of every name in every frame, so it allocates nothing and drops far pieces first.
 */
function crosses(points: readonly Point[], box: Point, halfW: number, halfH: number): boolean {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const ax = a.x - box.x, ay = a.y - box.y, bx = b.x - box.x, by = b.y - box.y;
    if ((ax > halfW && bx > halfW) || (ax < -halfW && bx < -halfW) || (ay > halfH && by > halfH) || (ay < -halfH && by < -halfH)) continue;
    // What is left misses only if the whole box is on one side of the line.
    const dx = bx - ax, dy = by - ay;
    if (Math.abs(ax * dy - ay * dx) <= halfW * Math.abs(dy) + halfH * Math.abs(dx)) return true;
  }
  return false;
}

/** Gives each label its centre, or null if there is no room for it. `over`: what the page lays over the map. */
export function arrange(l: Layout, sizes: ReadonlyMap<string, Size>, before: Before, over: readonly Box[] = []): Map<string, Point | null> {
  const taken: Box[] = [...over];
  const placed = new Map<string, Point | null>();

  /** Gives up once a spot costs `enough`: it can't be chosen any more. */
  const cost = (at: Point, { w, h }: Size, own: string | undefined, enough: number) => {
    let sum = 0;
    for (const s of l.shops) {
      const { rx, ry } = radii(s, l.mark);
      // The point of the box nearest the mark's centre, measured in mark radii.
      const dx = Math.max(0, Math.abs(at.x - s.x) - w / 2) / rx;
      const dy = Math.max(0, Math.abs(at.y - s.y) - h / 2) / ry;
      const near = dx * dx + dy * dy;
      // If every spot touches a mark, take the one that touches it least.
      if (near < 1) sum += COLLIDES * (2 - near);
    }
    for (const o of taken) {
      if (Math.abs(at.x - o.x) < (w + o.w) / 2 + 2 && Math.abs(at.y - o.y) < (h + o.h) / 2 + 1) sum += COLLIDES;
    }
    if (at.x - w / 2 < 2 || at.x + w / 2 > l.w - 2 || at.y - h / 2 < 2 || at.y + h / 2 > l.h - 2) sum += COLLIDES;
    if (sum >= enough) return sum;
    for (const t of l.threads) {
      if (t.id === own) continue;
      if (crosses(t.points, at, w / 2 + 2, h / 2)) sum += CROSSED;
    }
    return sum;
  };

  for (const label of labels(l, sizes)) {
    const size = sizes.get(label.id)!;
    let best = 0;
    let least = Infinity;
    label.spots.forEach((spot, i) => {
      const extra = i * LATER_SPOT - (before.get(label.id) === i ? STAY : 0);
      const c = cost(spot, size, label.own, least - extra) + extra;
      if (c < least) [best, least] = [i, c];
    });
    const shown = label.keep || least < COLLIDES - STAY;
    const spot = shown ? label.spots[best]! : null;
    if (spot) {
      taken.push({ ...spot, ...size });
      before.set(label.id, best);
    } else before.delete(label.id);
    placed.set(label.id, spot);
  }
  return placed;
}
