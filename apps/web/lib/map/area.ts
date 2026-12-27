/** The map of a place chosen anywhere in India, moved into the scene's frame. Pure. */
import type { TownData } from "./load.ts";
import { M_PER_DEG_LNG, project } from "./project.ts";

const M_PER_DEG_LNG_AT = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

/**
 * `/api/area` gives metres from the place itself; the scene counts them from Phaltan, with Phaltan's metres to a degree of
 * longitude. Both are flat, so the move is a shift and, east to west, a stretch of a few percent: the same `project` puts
 * the shops of the run there too, so they stand on these roads.
 */
export function inScene(map: TownData & { origin: { lat: number; lng: number } }): TownData {
  const [x0, y0] = project(map.origin.lng, map.origin.lat);
  const k = M_PER_DEG_LNG / M_PER_DEG_LNG_AT(map.origin.lat);
  const move = (row: number[], from: number) => row.map((v, i) => {
    if (i < from) return v;
    const odd = (i - from) % 2 === 1;
    // Delta-encoded: only the first pair is a position, the rest are steps.
    const first = i - from < 2;
    return odd ? v + (first ? y0 / map.unit : 0) : v * k + (first ? x0 / map.unit : 0);
  });
  return {
    unit: map.unit,
    roads: map.roads.map((r) => move(r, 1)),
    water: map.water.map((r) => move(r, 0)),
    buildings: map.buildings.map((r) => move(r, 0)),
  };
}

export const NO_STREETS: TownData = { unit: 1, roads: [], water: [], buildings: [] };
