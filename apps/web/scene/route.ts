/** The way a call goes: along the streets, from the buyer's door to the shop's. Pure. */
import { decode } from "@/lib/map/load.ts";

export interface Spot { x: number; z: number }

/** Wide roads are a little shorter than they are, so a call takes the road a driver would. By road class. */
const EFFORT = [0.75, 0.8, 0.85, 1, 1.25];

interface Piece { a: number; b: number; effort: number }

export class Roads {
  private at: Spot[] = [];
  private next: { to: number; cost: number }[][] = [];
  private pieces: Piece[] = [];

  constructor({ unit, roads }: { unit: number; roads: number[][] }) {
    const ids = new Map<string, number>();
    const node = (x: number, y: number) => {
      const key = `${x},${y}`;
      let id = ids.get(key);
      if (id === undefined) {
        ids.set(key, (id = this.at.length));
        this.at.push({ x, z: -y });
        this.next.push([]);
      }
      return id;
    };
    for (const row of roads) {
      const xy = decode(row, unit, 1);
      const effort = EFFORT[row[0]!] ?? 1;
      for (let i = 0; i + 3 < xy.length; i += 2) {
        const a = node(xy[i]!, xy[i + 1]!);
        const b = node(xy[i + 2]!, xy[i + 3]!);
        if (a === b) continue;
        const cost = gap(this.at[a]!, this.at[b]!) * effort;
        this.next[a]!.push({ to: b, cost });
        this.next[b]!.push({ to: a, cost });
        this.pieces.push({ a, b, effort });
      }
    }
    const main = this.largest();
    this.pieces = this.pieces.filter((p) => main.has(p.a));
  }

  /** From door to door, or null if there are no roads. */
  route(from: Spot, to: Spot): Spot[] | null {
    const start = this.nearest(from);
    const end = this.nearest(to);
    if (!start || !end) return null;
    if (start.piece === end.piece) return tidy([from, start.on, end.on, to]);
    const cost = new Map<number, number>();
    const via = new Map<number, number>();
    const queue = new Queue();
    const reach = (id: number, c: number, by: number) => {
      if (c >= (cost.get(id) ?? Infinity)) return;
      cost.set(id, c);
      via.set(id, by);
      queue.add(id, c);
    };
    for (const id of [start.piece.a, start.piece.b]) reach(id, gap(start.on, this.at[id]!) * start.piece.effort, -1);
    const rest = (id: number) => gap(end.on, this.at[id]!) * end.piece.effort;
    let best = Infinity;
    let last = -1;
    for (let top = queue.take(); top && top.cost < best; top = queue.take()) {
      if (top.cost > cost.get(top.id)!) continue;
      if ((top.id === end.piece.a || top.id === end.piece.b) && top.cost + rest(top.id) < best) [best, last] = [top.cost + rest(top.id), top.id];
      for (const n of this.next[top.id]!) reach(n.to, top.cost + n.cost, top.id);
    }
    if (last < 0) return null;
    const way: Spot[] = [];
    for (let id = last; id >= 0; id = via.get(id)!) way.push(this.at[id]!);
    return tidy([from, start.on, ...way.reverse(), end.on, to]);
  }

  /** The closest point of any road, and the piece it is on. */
  private nearest(p: Spot) {
    let best = Infinity;
    let found: { on: Spot; piece: Piece } | null = null;
    for (const piece of this.pieces) {
      const a = this.at[piece.a]!;
      const b = this.at[piece.b]!;
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
      const on = { x: a.x + dx * t, z: a.z + dz * t };
      const d = gap(p, on);
      if (d < best) [best, found] = [d, { on, piece }];
    }
    return found;
  }

  /** The nodes of the biggest connected part: a lane mapped on its own leads nowhere. */
  private largest(): Set<number> {
    const seen = new Set<number>();
    let best = new Set<number>();
    for (let i = 0; i < this.at.length; i++) {
      if (seen.has(i)) continue;
      const part = new Set([i]);
      for (const id of part) for (const n of this.next[id]!) part.add(n.to);
      for (const id of part) seen.add(id);
      if (part.size > best.size) best = part;
    }
    return best;
  }
}

const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** Drops doubles, and rounds the corners the way a wheel would. */
function tidy(way: Spot[], turn = 9): Spot[] {
  const p = way.filter((s, i) => i === 0 || gap(s, way[i - 1]!) > 0.5);
  if (p.length < 3) return p;
  const out = [p[0]!];
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1]!, p[i]!, p[i + 1]!];
    const to = (q: Spot) => { const k = Math.min(0.45, turn / gap(b, q)); return { x: b.x + (q.x - b.x) * k, z: b.z + (q.z - b.z) * k }; };
    const [s, e] = [to(a), to(c)];
    out.push(s, { x: (s.x + 2 * b.x + e.x) / 4, z: (s.z + 2 * b.z + e.z) / 4 }, e);
  }
  return [...out, p.at(-1)!];
}

/** A binary heap: cheapest first. */
class Queue {
  private heap: { id: number; cost: number }[] = [];

  add(id: number, cost: number) {
    const h = this.heap;
    let i = h.push({ id, cost }) - 1;
    for (let up = (i - 1) >> 1; i > 0 && h[up]!.cost > h[i]!.cost; i = up, up = (i - 1) >> 1) [h[i], h[up]] = [h[up]!, h[i]!];
  }

  take() {
    const h = this.heap;
    const top = h[0];
    const last = h.pop();
    if (h.length === 0 || !last) return top;
    h[0] = last;
    for (let i = 0; ;) {
      const [l, r] = [2 * i + 1, 2 * i + 2];
      let least = i;
      if (l < h.length && h[l]!.cost < h[least]!.cost) least = l;
      if (r < h.length && h[r]!.cost < h[least]!.cost) least = r;
      if (least === i) return top;
      [h[i], h[least]] = [h[least]!, h[i]!];
      i = least;
    }
  }
}
