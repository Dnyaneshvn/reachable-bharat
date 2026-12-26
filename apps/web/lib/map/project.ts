/** The scene's origin: the centre of Phaltan. */
export const ORIGIN = { lng: 74.4299, lat: 17.9908 };

export const M_PER_DEG_LAT = 110_665;
export const M_PER_DEG_LNG = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);

/** Metres east and north of the origin. Flat-earth is fine here: Baramati is 23 km away in a straight line. */
export function project(lng: number, lat: number): [x: number, y: number] {
  return [(lng - ORIGIN.lng) * M_PER_DEG_LNG, (lat - ORIGIN.lat) * M_PER_DEG_LAT];
}
