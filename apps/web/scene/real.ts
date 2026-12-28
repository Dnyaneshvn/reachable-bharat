import type { PreviewShop, RealSearch, SearchCall } from "@/lib/live/real-search.ts";
import type { At } from "@/lib/map/towns.ts";
import { flat, markSeed, type SceneModel, type ShopView } from "./model.ts";

function located(row: Partial<At> & { unlocated?: boolean }): row is At {
  return !row.unlocated && Number.isFinite(row.lat) && Number.isFinite(row.lng);
}

/** Round the town, clear of every shop that has a place: never close enough to read as a street. */
const RING_MIN = 1800;
const RING_MAX = 9000;
export function orbit(origin: { x: number; z: number }, placed: { x: number; z: number }[], count: number) {
  const far = Math.max(0, ...placed.map((p) => Math.hypot(p.x - origin.x, p.z - origin.z)));
  const radius = Math.min(RING_MAX, Math.max(RING_MIN, far * 1.25));
  // Evenly spaced, from the top of the ring.
  const at = (i: number) => {
    const a = -Math.PI / 2 + (i / Math.max(1, count)) * Math.PI * 2;
    return { x: origin.x + radius * Math.cos(a), z: origin.z + radius * Math.sin(a) };
  };
  return { radius, at };
}

export function previewModel(origin: At, shops: PreviewShop[]): SceneModel {
  const centre = flat(origin);
  const placed = shops.filter(located);
  const lost = shops.filter((s) => !located(s));
  const ring = orbit(centre, placed.map((p) => flat(p as At)), lost.length);
  return {
    origin: centre, active: null, speaking: null, target: null, threads: [], orbit: lost.length ? ring.radius : null,
    shops: shops.map(shop => located(shop)
      ? { id: shop.id, seed: markSeed("real", shop.id), name: shop.name, ...flat(shop), preview: true, state: "unreached", approx: !!shop.approx }
      : { id: shop.id, seed: markSeed("real", shop.id), name: shop.name, ...ring.at(lost.indexOf(shop)), preview: true, state: "unreached", approx: false, ring: true, web: shop.source_domain ?? null }),
  };
}

export function verdict(call: SearchCall, budget: number | null): Pick<ShopView, "state" | "over"> {
  if (call.status === "connected" || (call.status === "calling" && call.reached)) return { state: "connected" };
  if (call.status === "calling") return { state: "dialing" };
  if (!call.reached || call.status === "failed") return { state: "unknown" };
  if (call.has_item !== "yes" || budget == null) return { state: call.has_item };
  if (call.price_inr == null) return { state: "unknown" };
  return call.price_inr > budget ? { state: "no", over: true } : { state: "yes" };
}

/** Null without an origin: a status from before backend-17 has no positions, and the panel says it all. */
export function realModel(search: RealSearch): SceneModel | null {
  if (!search.origin || !Number.isFinite(search.origin.lat) || !Number.isFinite(search.origin.lng)) return null;
  const model = previewModel(search.origin, []);
  const calls = search.calls ?? [];
  const skipped = search.skipped ?? [];
  const lost = [...calls, ...skipped].filter((row) => !located(row));
  const ring = orbit(model.origin, [...calls, ...skipped].filter(located).map((p) => flat(p as At)), lost.length);
  if (lost.length) model.orbit = ring.radius;
  const spot = (row: (typeof lost)[number]) => (located(row) ? { ...flat(row), approx: !!row.approx } : { ...ring.at(lost.indexOf(row)), approx: false, ring: true, web: (row as { source_domain?: string | null }).source_domain ?? null });
  const sources = new Map<string, string>();
  const reached: string[] = [];
  for (const call of calls) {
    // A null preview id denotes a referral. Without its parent id only a single
    // prior answered call is unambiguous, even if it was off the map.
    const parent = call.referred_from ?? (call.shop_id === null && reached.length === 1 ? reached[0] : null);
    if (call.reached) reached.push(call.request_id);
    const id = call.request_id;
    const result = verdict(call, search.budget_inr);
    const where = spot(call);
    const { approx } = where;
    model.shops.push({ id, seed: markSeed("real", call.shop_id ?? id), name: call.shop, ...where, ...result });
    const from = parent && sources.get(parent);
    if (from) model.threads.push({ id: "r-" + id, kind: "referral", from, to: id, ...result, status: null, approx });
    const live = result.state === "dialing" || result.state === "connected";
    if (live) model.active = id;
    // A self call starts and ends at the buyer. There is no route to draw.
    if (!search.own_phone) model.threads.push({ id: "c-" + id, kind: "call", from: null, to: id, ...result,
      status: result.state === "dialing" ? "dialing" : live || call.reached ? "connected" : "failed", approx });
    sources.set(id, id);
    if (call.shop_id) sources.set(call.shop_id, id);
  }
  for (const [i, row] of skipped.entries()) {
    model.shops.push({ id: "skip-" + i, seed: markSeed("real", row.shop_id ?? row.shop), name: row.shop, ...spot(row), state: "unreached" });
  }
  return model;
}
