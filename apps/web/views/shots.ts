import { project } from "@/lib/map/project.ts";
import { PUNE_AREAS } from "@/lib/map/towns.ts";
import type { Phase } from "@/lib/run/phase.ts";
import type { SceneModel } from "@/scene/model.ts";
import type { Shot } from "@/scene/town.ts";

const FAR = 8000;
type Spot = SceneModel["origin"];
/** In another town than the buyer's. */
const isFar = (m: SceneModel, s: Spot) => Math.hypot(s.x - m.origin.x, s.z - m.origin.z) > FAR;
/** The place a question is about, if that is across the same city: then both ends fit in one picture. */
const across = (m: SceneModel) => (m.target && !isFar(m, m.target) ? [m.target] : []);

const active = (m: SceneModel) => m.shops.find((s) => s.id === m.active);

/** The whole search, leaning a little towards the shop being called. */
export function landingShot(m: SceneModel, phone: boolean): Shot {
  return {
    points: [m.origin, ...m.shops],
    safe: phone ? [0.16, 0.13, 0.8, 0.355] : [0.44, 0.15, 0.93, 0.54],
    minSpan: 700,
    lean: active(m),
  };
}

/** Baramati's market, where the landing goes before any shop there is on the map. */
const BARAMATI = { x: 15_193, z: -17_384 };
const spot = ({ lng, lat }: { lng: number; lat: number }): Spot => {
  const [x, y] = project(lng, lat);
  return { x, z: -y };
};
/** Katraj, where the search from Narhe goes when it goes farther: across the city, not to another town. */
const KATRAJ = spot(PUNE_AREAS.find((a) => a.name === "Katraj")!);
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** `asks`: this run stops for a question, and its card needs the right side of the screen. The map holds still then, so the
 * room is there from the start.
 *
 * The landing's camera goes where the calls are: to the next town with them, or because the visitor named it. */
export function heroShot(visit: boolean, asks: boolean) {
  return (m: SceneModel, phone: boolean): Shot => {
    const next = isFar(m, KATRAJ) ? BARAMATI : KATRAJ;
    // In the next town, or nearer the other part of the city than the buyer.
    const away = m.shops.filter((s) => isFar(m, s) || (next === KATRAJ && apart(s, KATRAJ) < apart(s, m.origin)));
    const there = visit || away.some((s) => s.state !== "unreached");
    const near = landingShot({ ...m, shops: m.shops.filter((s) => !away.includes(s)) }, phone);
    if (!there) return asks && !phone ? { ...near, safe: [0.3, 0.14, 0.56, 0.48] } : near;
    // Leaning towards a shop in the town just left would pull the camera out of this one.
    return { ...landingShot({ ...m, shops: away }, phone), points: away.length > 0 ? away : [next], minSpan: 900 };
  };
}

/** Close on one shop. The card covers the rest. */
function callShot(m: SceneModel, phone: boolean): Shot {
  const shop = active(m) ?? m.shops.find((s) => s.id === m.threads.at(-1)?.to);
  return {
    points: [shop ?? m.origin],
    safe: phone ? [0.1, 0.04, 0.9, 0.16] : [0.02, 0.2, 0.42, 0.8],
    minSpan: phone ? 460 : 620,
  };
}

/** Everything in view, to the left of a card or in the strip above it. */
function besideCard(m: SceneModel, phone: boolean): Shot {
  return { points: [m.origin, ...m.shops], safe: phone ? [0.2, 0.1, 0.8, 0.27] : [0.1, 0.24, 0.4, 0.74], minSpan: 700 };
}

/** The buyer agreed: out over the road between the towns. Nothing covers the map. */
function leavingShot(m: SceneModel, phone: boolean): Shot {
  const away = m.shops.filter((s) => isFar(m, s));
  const safe = phone ? ([0.16, 0.14, 0.84, 0.6] as const) : ([0.15, 0.15, 0.75, 0.75] as const);
  return { points: [m.origin, ...away, ...across(m)], safe, minSpan: away.length > 0 ? 5000 : 900 };
}

/** The shop that has it and the town around it, if any; else the whole search. A phone has room for the shop only. */
function ledgerShot(m: SceneModel, phone: boolean): Shot {
  const yes = m.shops.filter((s) => s.state === "yes");
  const near = [m.origin, ...m.shops].filter((p) => yes.some((s) => Math.hypot(p.x - s.x, p.z - s.z) < FAR));
  const found = phone ? yes : near;
  const safe = phone ? ([0.2, 0.06, 0.8, 0.14] as const) : ([0.08, 0.24, 0.36, 0.72] as const);
  return { points: found.length > 0 ? found : [m.origin, ...m.shops], safe, minSpan: phone ? 500 : 800 };
}

/** The landing's story: the map has its own half of the page, or the top of a phone. */
export function storyShot(m: SceneModel): Shot {
  const away = m.shops.some((s) => isFar(m, s));
  // The place a question is about is in the picture while it is asked.
  return { points: [m.origin, ...m.shops, ...across(m)], // Baramati's own name stands above its shops.
    safe: away ? [0.17, 0.32, 0.83, 0.82] : [0.17, 0.2, 0.78, 0.8], minSpan: away ? 5000 : 800, lean: active(m) };
}

export const SHOTS: Record<Phase, (m: SceneModel, phone: boolean) => Shot> = {
  brief: (m, phone) => ({ ...besideCard(m, phone), ...(phone && { safe: [0.2, 0.09, 0.8, 0.15] as const }) }),
  call: callShot,
  gate: (m, phone) => ({ ...besideCard(m, phone), points: [m.origin, ...m.shops, ...across(m)] }),
  leaving: leavingShot,
  ledger: ledgerShot,
  stopped: leavingShot,
};

/** The workspace: the map has two thirds of the screen to itself, or the top of a phone. */
export function workShot(now: Phase, asking: boolean) {
  return (m: SceneModel, phone: boolean): Shot => {
    const safe = phone ? ([0.2, 0.24, 0.8, 0.86] as const) : ([0.16, 0.2, 0.84, 0.82] as const);
    if (asking) return { points: [m.origin], safe, minSpan: phone ? 900 : 1500 };
    const away = m.shops.filter((s) => isFar(m, s));
    if (across(m).length > 0 && (now === "gate" || now === "leaving" || now === "stopped")) return { points: [m.origin, ...m.shops, ...across(m)], safe: phone ? [0.2, 0.34, 0.8, 0.86] : safe, minSpan: 760 };
    if (now === "leaving") return { points: [m.origin, ...(away.length > 0 ? away : [m.target ?? BARAMATI])], safe, minSpan: 5000 };
    const yes = m.shops.filter((s) => s.state === "yes");
    const far = now === "ledger" ? away.some((s) => yes.includes(s)) : away.some((s) => s.state !== "unreached");
    // Across the town it is in, never both: at that distance no shop could be told from another.
    const there = far ? away : [m.origin, ...m.shops.filter((s) => !away.includes(s))];
    return { points: there, safe, minSpan: 760, lean: now === "ledger" ? yes[0] : active(m) };
  };
}

/** Round a place chosen anywhere, before a search: the place and its `fit` nearest shops, beside the page or above it. */
export function browseShot(fit: number, start = false) {
  return (m: SceneModel, phone: boolean): Shot => {
    const near = m.shops.slice(0, fit);
    // `start`: the question stands in the lower half of the screen, so they are above it.
    const safe = start ? (phone ? ([0.08, 0.1, 0.92, 0.36] as const) : ([0.1, 0.1, 0.9, 0.44] as const))
      : phone ? ([0.12, 0.22, 0.88, 0.9] as const) : ([0.12, 0.2, 0.86, 0.84] as const);
    return { points: [m.origin, ...near], safe, minSpan: phone ? 1200 : 1800 };
  };
}
