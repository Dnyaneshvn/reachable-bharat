import type { Phase } from "@/lib/run/phase.ts";
import type { SceneModel } from "@/scene/model.ts";
import type { Shot } from "@/scene/town.ts";

const active = (m: SceneModel) => m.shops.find((s) => s.id === m.active);

/** The whole search, leaning a little towards the shop being called. */
export function landingShot(m: SceneModel, phone: boolean): Shot {
  return {
    points: [m.origin, ...m.shops],
    safe: phone ? [0.16, 0.16, 0.8, 0.42] : [0.44, 0.15, 0.93, 0.54],
    minSpan: 700,
    lean: active(m),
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

const FAR = 8000;

/** Everything in view, to the left of a card or in the strip above it. */
function besideCard(m: SceneModel, phone: boolean): Shot {
  return { points: [m.origin, ...m.shops], safe: phone ? [0.2, 0.1, 0.8, 0.27] : [0.1, 0.24, 0.4, 0.74], minSpan: 700 };
}

/** The buyer agreed: out over the road between the towns. Nothing covers the map. */
function leavingShot(m: SceneModel, phone: boolean): Shot {
  const away = m.shops.filter((s) => Math.hypot(s.x, s.z) > FAR);
  const safe = phone ? ([0.16, 0.14, 0.84, 0.6] as const) : ([0.15, 0.15, 0.75, 0.75] as const);
  return { points: [m.origin, ...away], safe, minSpan: away.length > 0 ? 5000 : 900 };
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
  const away = m.shops.some((s) => Math.hypot(s.x, s.z) > FAR);
  return { points: [m.origin, ...m.shops], // Baramati's own name stands above its shops.
    safe: away ? [0.17, 0.32, 0.83, 0.82] : [0.17, 0.2, 0.78, 0.8], minSpan: away ? 5000 : 800, lean: active(m) };
}

export const SHOTS: Record<Phase, (m: SceneModel, phone: boolean) => Shot> = {
  brief: (m, phone) => ({ ...besideCard(m, phone), ...(phone && { safe: [0.2, 0.09, 0.8, 0.15] as const }) }),
  call: callShot,
  gate: besideCard,
  leaving: leavingShot,
  ledger: ledgerShot,
  stopped: leavingShot,
};
