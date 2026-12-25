import type { SceneModel } from "@/scene/model.ts";
import type { Shot } from "@/scene/town.ts";

const active = (m: SceneModel) => m.shops.find((s) => s.id === m.active);

/** The whole search, leaning a little towards the shop being called. */
export function landingShot(m: SceneModel, phone: boolean): Shot {
  return {
    points: [m.origin, ...m.shops],
    safe: phone ? [0.16, 0.16, 0.8, 0.42] : [0.44, 0.15, 0.93, 0.62],
    minSpan: 700,
    lean: active(m),
  };
}

/** Close on one shop. The card covers the rest. */
export function callShot(m: SceneModel, phone: boolean): Shot {
  const shop = active(m) ?? m.shops.find((s) => s.id === m.threads.at(-1)?.to);
  return {
    points: [shop ?? m.origin],
    safe: phone ? [0.1, 0.04, 0.9, 0.16] : [0.02, 0.2, 0.42, 0.8],
    minSpan: phone ? 460 : 620,
  };
}

const FAR = 8000;

/** Phaltan while the question is open. If the buyer agrees, out over the road and down into Baramati. */
export function gateShot(m: SceneModel, phone: boolean): Shot {
  const away = m.shops.filter((s) => Math.hypot(s.x, s.z) > FAR);
  const calling = away.find((s) => s.id === m.active);
  const safe = phone ? ([0.2, 0.1, 0.8, 0.27] as const) : ([0.1, 0.24, 0.43, 0.74] as const);
  const open = phone ? ([0.16, 0.14, 0.84, 0.6] as const) : ([0.15, 0.15, 0.75, 0.75] as const);
  if (calling) return { points: away, safe: open, minSpan: 1300, lean: calling };
  if (away.length > 0) return { points: [m.origin, ...away], safe: open, minSpan: 5000 };
  return { points: [m.origin, ...m.shops], safe, minSpan: 700 };
}
