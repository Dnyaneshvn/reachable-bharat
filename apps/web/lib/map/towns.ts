/** The towns there is a map of, and where in them a search starts. Pure. */
import { M_PER_DEG_LAT, M_PER_DEG_LNG } from "./project.ts";

export type TownId = "phaltan" | "baramati" | "pune";
export interface At { lng: number; lat: number }

/** The middle of each map. */
export const MAPPED: Record<TownId, At> = {
  phaltan: { lng: 74.4299, lat: 17.9908 },
  baramati: { lng: 74.5734, lat: 18.1479 },
  pune: { lng: 73.8217, lat: 18.4447 },
};
/** The corner-to-corner of the biggest of them, and less than half the way between any two. In metres. */
export const TOWN_REACH = 11_000;

/** The parts of Pune that have a name on the map, and their middles as the backend has them (backend-11). */
export const PUNE_AREAS = [
  { name: "Narhe", lng: 73.8217, lat: 18.4447 },
  { name: "Dhayari", lng: 73.8122, lat: 18.4588 },
  { name: "Sinhgad Road", lng: 73.822, lat: 18.47 },
  { name: "Katraj", lng: 73.861, lat: 18.453 },
  { name: "Bibwewadi", lng: 73.862, lat: 18.475 },
  { name: "Market Yard", lng: 73.87, lat: 18.4855 },
] as const;

/** Which of them this place is in. */
export function townAt({ lng, lat }: At): TownId | null {
  const far = (at: At) => Math.hypot((at.lng - lng) * M_PER_DEG_LNG, (at.lat - lat) * M_PER_DEG_LAT);
  return (Object.keys(MAPPED) as TownId[]).find((id) => far(MAPPED[id]) < TOWN_REACH) ?? null;
}

/** Where a recorded search starts. */
export function townOf(events: readonly { type: string; origin?: At }[]): TownId | undefined {
  const at = events.find((e) => e.type === "run.started")?.origin;
  return (at && townAt(at)) ?? undefined;
}
