/**
 * Bakes the demo area's map once, so the app needs no tile provider and no key.
 *
 *   node scripts/bake-map.ts          (raw downloads are cached in .cache/, delete it to refetch)
 *
 * Roads, rivers and places: OpenStreetMap via Overpass (ODbL).
 * Buildings: Microsoft Global ML Building Footprints (ODbL). OSM has 321 buildings mapped in Phaltan, this
 * set has 10,290 (counted 25 Dec 2026). Without it the town would be a few blocks in an empty field.
 *
 * Output: x east, y north, in whole `unit` metres from Phaltan's centre, each line delta-encoded.
 */
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { project } from "../lib/map/project.ts";
import { PUNE_AREAS } from "../lib/map/towns.ts";

type Box = { s: number; w: number; n: number; e: number };
type Pt = [number, number];
interface OsmElement {
  type: string;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
}

const CACHE = new URL("../.cache/", import.meta.url);
const OUT = new URL("../public/map/", import.meta.url);
const AGENT = "map-bake-script/1.0";
const FOOTPRINTS = "https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv";

/** `parts`: where there are buildings, `reach` metres round each. `lanes`: the same for the small streets, if not everywhere. */
interface Baked { file: string; box: Box; parts: { at: readonly [number, number]; reach: number }[]; quadkeys: string[]; lanes?: number }
const TOWNS: Baked[] = [
  { file: "phaltan", box: { s: 17.955, w: 74.395, n: 18.02, e: 74.475 }, parts: [{ at: [74.4335, 17.991], reach: 2400 }], quadkeys: ["123301203"] },
  { file: "baramati", box: { s: 18.125, w: 74.545, n: 18.175, e: 74.605 }, parts: [{ at: [74.5725, 18.1505], reach: 1700 }], quadkeys: ["123301212"] },
  // From Narhe to Market Yard. Every building and lane of that much city would be several megabytes.
  { file: "pune", box: { s: 18.435, w: 73.795, n: 18.5, e: 73.89 }, parts: PUNE_AREAS.map(({ lng, lat }) => ({ at: [lng, lat] as const, reach: 780 })), quadkeys: ["123301202", "123301203"], lanes: 1300 },
];
const REGION: Box = { s: 17.9, w: 74.28, n: 18.26, e: 74.72 };
/** The main roads for 50 km around, seen only on the way down from orbit (`scene/globe.ts`). */
const WEB: Box = { s: 17.5, w: 73.9, n: 18.48, e: 74.96 };

/** The same round Pune. */
const PUNE_WEB: Box = { s: 18.1, w: 73.4, n: 18.85, e: 74.25 };

/** 0 is the widest. The renderer picks width and brightness from this. */
const ROAD_CLASS: Record<string, number> = {
  motorway: 0, trunk: 0, primary: 0, secondary: 1, tertiary: 2, unclassified: 3, residential: 3, service: 4,
};

async function cached(name: string, fetcher: () => Promise<Uint8Array>): Promise<URL> {
  const file = new URL(name, CACHE);
  if (!existsSync(file)) await writeFile(file, await fetcher());
  return file;
}

async function overpass(name: string, query: string): Promise<OsmElement[]> {
  const file = await cached(name, async () => {
    // The public server answers 502/504 when full; it asks for exponential backoff.
    for (let wait = 10_000; ; wait *= 2) {
      const res = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        headers: { "User-Agent": AGENT },
        body: new URLSearchParams({ data: `[out:json][timeout:90];${query}` }),
      });
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
      if (wait > 160_000) throw new Error(`Overpass: ${res.status}`);
      console.log(`Overpass ${res.status}, retrying in ${wait / 1000}s`);
      await new Promise((r) => setTimeout(r, wait));
    }
  });
  return (JSON.parse(await readFile(file, "utf8")) as { elements: OsmElement[] }).elements;
}

async function footprints(quadkey: string): Promise<URL> {
  return cached(`${quadkey}.csv.gz`, async () => {
    const links = await (await fetch(FOOTPRINTS)).text();
    const row = links.split("\n").find((l) => l.startsWith(`India,${quadkey},`));
    const url = row?.split(",")[2];
    if (!url) throw new Error(`No footprint tile ${quadkey}`);
    return new Uint8Array(await (await fetch(url)).arrayBuffer());
  });
}

/** Douglas–Peucker, tolerance in metres. */
function simplify(points: Pt[], tolerance: number): Pt[] {
  if (points.length < 3) return points;
  const a = points[0]!;
  const b = points.at(-1)!;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  let far = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const d = len === 0
      ? Math.hypot(p[0] - a[0], p[1] - a[1])
      : Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / len;
    if (d > far) [far, at] = [d, i];
  }
  if (far <= tolerance) return [a, b];
  return [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
}

function encode(points: Pt[], unit: number): number[] {
  const out: number[] = [];
  let px = 0;
  let py = 0;
  for (const [x, y] of points) {
    const qx = Math.round(x / unit);
    const qy = Math.round(y / unit);
    if (out.length > 0 && qx === px && qy === py) continue;
    out.push(qx - px, qy - py);
    [px, py] = [qx, qy];
  }
  return out;
}

const line = (el: OsmElement): Pt[] => (el.geometry ?? []).map((g) => project(g.lon, g.lat));
const bbox = (b: Box) => `(${b.s},${b.w},${b.n},${b.e})`;

const isRoad = (el: OsmElement) => ROAD_CLASS[el.tags?.highway ?? ""] !== undefined;

/** Roads meet at points they share. Those points are kept, so that a call can be led along the streets. */
function roads(elements: OsmElement[], unit: number, tolerance: number): number[][] {
  const uses = new Map<string, number>();
  const key = (g: { lat: number; lon: number }) => `${g.lat},${g.lon}`;
  for (const el of elements) if (isRoad(el)) for (const g of el.geometry ?? []) uses.set(key(g), (uses.get(key(g)) ?? 0) + 1);
  return elements.flatMap((el) => {
    if (!isRoad(el)) return [];
    const points = line(el);
    const kept: Pt[] = [];
    let from = 0;
    (el.geometry ?? []).forEach((g, i) => {
      if (i === 0 || (i < points.length - 1 && uses.get(key(g))! < 2)) return;
      kept.push(...simplify(points.slice(from, i + 1), tolerance).slice(0, -1));
      from = i;
    });
    kept.push(points.at(-1)!);
    const coords = encode(kept, unit);
    return coords.length >= 4 ? [[ROAD_CLASS[el.tags!.highway!]!, ...coords]] : [];
  }).sort((a, b) => b[0]! - a[0]!);
}

const water = (elements: OsmElement[], unit: number, tolerance: number) =>
  elements.filter((el) => el.tags?.waterway).map((el) => encode(simplify(line(el), tolerance), unit));

function ringArea(p: Pt[]): number {
  let sum = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

/** How far a point is from the nearest of the parts, and whether that is within its reach. */
function nearest(town: Baked, [x, y]: Pt, reach?: number) {
  const all = town.parts.map((p) => {
    const [cx, cy] = project(p.at[0], p.at[1]);
    return { d: Math.hypot(x - cx, y - cy), reach: reach ?? p.reach };
  });
  return { d: Math.min(...all.map((p) => p.d)), in: all.some((p) => p.d <= p.reach) };
}

/** Counter-clockwise rings, nearest to a centre first, so a slow phone can draw only the first few thousand. */
async function buildings(town: Baked, unit: number): Promise<number[][]> {
  const { box } = town;
  const found: { d: number; row: number[] }[] = [];
  for (const quadkey of town.quadkeys) for await (const text of createInterface({ input: createReadStream(await footprints(quadkey)).pipe(createGunzip()) })) {
    const at = text.indexOf("[[[") + 3;
    const [lng, lat] = text.slice(at, text.indexOf("]", at)).split(",").map(Number) as Pt;
    if (lng < box.w || lng > box.e || lat < box.s || lat > box.n) continue;
    const ring = (JSON.parse(text) as { geometry: { coordinates: Pt[][] } }).geometry.coordinates[0]!;
    const pts = ring.map(([x, y]) => project(x, y));
    const { d, in: near } = nearest(town, pts[0]!);
    if (!near) continue;
    // Split at the far corner first: a closed ring has no baseline to simplify against.
    const mid = Math.floor(pts.length / 2);
    const slim = [...simplify(pts.slice(0, mid + 1), 1).slice(0, -1), ...simplify(pts.slice(mid), 1).slice(0, -1)];
    const area = ringArea(slim);
    if (slim.length < 3 || Math.abs(area) < 18) continue;
    if (area < 0) slim.reverse();
    const row = encode(slim, unit);
    if (row.length >= 6) found.push({ d, row });
  }
  return found.sort((a, b) => a.d - b.d).map((f) => f.row);
}

async function save(name: string, data: unknown) {
  const file = new URL(`${name}.json`, OUT);
  await writeFile(file, JSON.stringify(data));
  console.log(`${name}.json  ${((await stat(file)).size / 1024).toFixed(0)} KB`);
}

await mkdir(CACHE, { recursive: true });
await mkdir(OUT, { recursive: true });

for (const town of TOWNS) {
  const osm = await overpass(`${town.file}.json`, `(way["highway"]${bbox(town.box)};way["waterway"]${bbox(town.box)};);out geom;`);
  const some = town.lanes === undefined ? osm : osm.filter((el) => !isRoad(el) || ROAD_CLASS[el.tags!.highway!]! < 3 || (ROAD_CLASS[el.tags!.highway!]! < 4 && line(el).some((p) => nearest(town, p, town.lanes).in)));
  const data = { unit: 0.5, roads: roads(some, 0.5, 1.5), water: water(osm, 0.5, 3), buildings: await buildings(town, 0.5) };
  console.log(`${town.file}: ${data.roads.length} roads, ${data.buildings.length} buildings`);
  await save(town.file, data);
}

const region = await overpass(
  "region.json",
  `(way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"]${bbox(REGION)};way["waterway"="river"]${bbox(REGION)};);out geom;`,
);
const places = await overpass("places.json", `node["place"~"^(town|village)$"]["name"]${bbox(REGION)};out;`);
await save("region", {
  unit: 4,
  roads: roads(region, 4, 18),
  water: water(region, 4, 25),
  places: places.map((p) => {
    const [x, y] = project(p.lon!, p.lat!);
    const t = p.tags!;
    return { x: Math.round(x), y: Math.round(y), town: t.place === "town", en: t.name, mr: t["name:mr"], hi: t["name:hi"] };
  }),
});

const web = await overpass("web.json", `way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"]${bbox(WEB)};out geom;`);
await save("web", { unit: 20, roads: roads(web, 20, 70) });
const puneWeb = await overpass("pune-web.json", `way["highway"~"^(motorway|trunk|primary|secondary)$"]${bbox(PUNE_WEB)};out geom;`);
await save("pune-web", { unit: 20, roads: roads(puneWeb, 20, 70) });
