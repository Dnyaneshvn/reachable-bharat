/** The baked map files (scripts/bake-map.ts). */
import type { TownId } from "./towns.ts";

export interface TownData {
  unit: number;
  /** [road class, x0, y0, dx1, dy1, …] */
  roads: number[][];
  water: number[][];
  /** [x0, y0, dx1, dy1, …], counter-clockwise, nearest to the centre first. */
  buildings: number[][];
}

export interface PlaceName {
  x: number;
  y: number;
  town: boolean;
  /** Part of a town: named in the streets too, and not only from high up. */
  area?: boolean;
  en: string;
  mr?: string;
  hi?: string;
}

export interface RegionData {
  unit: number;
  roads: number[][];
  water: number[][];
  places: PlaceName[];
}

async function json<T>(name: string): Promise<T> {
  const res = await fetch(`/map/${name}.json`);
  if (!res.ok) throw new Error(`map/${name}.json: ${res.status}`);
  return (await res.json()) as T;
}

export const loadTown = (name: TownId) => json<TownData>(name);
/** The main roads for 50 km around, for the way down from orbit. Phaltan's reach as far as Baramati. */
export const webOf = (name: TownId) => (name === "pune" ? "pune-web" : "web");
export const loadWeb = (name: TownId) => json<{ unit: number; roads: number[][] }>(webOf(name));
export const loadRegion = () => json<RegionData>("region");

/** Undoes the delta encoding. Returns x, y pairs in metres. */
export function decode(row: readonly number[], unit: number, from = 0): number[] {
  const out: number[] = [];
  let x = 0;
  let y = 0;
  for (let i = from; i + 1 < row.length; i += 2) {
    x += row[i]!;
    y += row[i + 1]!;
    out.push(x * unit, y * unit);
  }
  return out;
}
