/** The dark, still part of the town: streets, buildings and the light that falls on them. */
import {
  AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Mesh, PlaneGeometry, ShaderMaterial,
  ShapeUtils, Vector2, Vector3, Vector4,
} from "three";
import { decode, type RegionData, type TownData } from "@/lib/map/load.ts";
import { color } from "@/lib/tokens.ts";
import { GLOW, LOOK } from "./glow.ts";
import { focus, lampPower } from "./lights.ts";
import { Line, polyline, type Segment } from "./line.ts";

export const MAX_LIGHTS = 8;
/** xyz is where, w is how bright. Shared by every building and street. */
export const lights = {
  at: { value: Array.from({ length: MAX_LIGHTS }, () => new Vector4()) },
  color: { value: Array.from({ length: MAX_LIGHTS }, () => new Vector3()) },
};

/** 0 to 1: how far the buildings stand up from the ground, and how much of the town is there at all. Set in every frame. */
export const rise = { value: 1 };
export const shown = { value: 1 };

const night = new Color(color["ink-900"]);

const lit = /* glsl */ `
  uniform vec4 uLight[${MAX_LIGHTS}]; uniform vec3 uLightColor[${MAX_LIGHTS}];
  vec3 lamps(vec3 p, vec3 n) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < ${MAX_LIGHTS}; i++) {
      vec3 to = uLight[i].xyz - p;
      float d = length(to);
      float face = 0.35 + 0.65 * max(dot(n, to / max(d, 0.001)), 0.0);
      sum += uLightColor[i] * uLight[i].w * face / (1.0 + d * d / 1100.0);
    }
    return sum;
  }
`;
const fade = /* glsl */ `
  uniform vec3 uFocus;
  float nearness(vec3 p) { return 1.0 - smoothstep(0.45, 1.0, distance(p.xz, uFocus.xy) / uFocus.z); }
`;

const litUniforms = () => ({ uLight: lights.at, uLightColor: lights.color, uFocus: focus, uNight: { value: night }, uRise: rise, uShown: shown });

/** Storeys aren't in the data. A steady guess from the footprint keeps the skyline uneven but low. */
function height(area: number, i: number): number {
  const wobble = ((i * 2654435761) >>> 0) / 4294967296;
  return (area > 260 ? 7 : 3.6) + wobble * (area > 90 ? 6.5 : 2.6);
}

export type LampLight = (x: number, z: number) => number;

/** How much light reaches a point from the lamps near it. They stand in a grid of `CELL` metres, to look only close by. */
export function lampLight(spots: Float32Array): LampLight {
  const CELL = 40;
  const grid = new Map<number, number[]>();
  const cell = (cx: number, cz: number) => (cx + 32768) * 65536 + cz + 32768;
  for (let i = 0; i < spots.length; i += 2) {
    const key = cell(Math.floor(spots[i]! / CELL), Math.floor(spots[i + 1]! / CELL));
    const there = grid.get(key);
    if (there) there.push(i);
    else grid.set(key, [i]);
  }
  return (x, z) => {
    let sum = 0;
    const [cx, cz] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const i of grid.get(cell(cx + a, cz + b)) ?? []) {
        const d2 = (spots[i]! - x) ** 2 + (spots[i + 1]! - z) ** 2;
        sum += Math.max(0, 1 - d2 / 1500) / (1 + d2 / 130);
      }
    }
    return Math.min(1, sum);
  };
}

/** Some of the town's buildings. `lamp`: the light of the street lamps, if there are any. `flat`: roofs only, on the ground. */
export function buildings(data: TownData, from: number, to: number, lamp?: LampLight, flat = false): Mesh {
  const glow: number[] = [];
  const position: number[] = [];
  const normal: number[] = [];
  const shade: number[] = [];
  const up = [0, 1, 0];
  data.buildings.slice(from, to).forEach((row, k) => {
    const i = from + k;
    const xy = decode(row, data.unit);
    const ring = Array.from({ length: xy.length / 2 }, (_, k) => new Vector2(xy[k * 2]!, xy[k * 2 + 1]!));
    const h = flat ? 0.5 : height(Math.abs(ShapeUtils.area(ring)), i);
    // y is north in the data and -z in the scene.
    for (const [a, b, c] of ShapeUtils.triangulateShape(ring, []) as [number, number, number][]) {
      for (const v of [ring[a]!, ring[b]!, ring[c]!]) {
        position.push(v.x, h, -v.y);
        normal.push(...up);
        shade.push(1);
        glow.push(0);
      }
    }
    if (flat) return;
    ring.forEach((p, k) => {
      const q = ring[(k + 1) % ring.length]!;
      const len = p.distanceTo(q) || 1;
      const n = [(q.y - p.y) / len, 0, (q.x - p.x) / len];
      const [atP, atQ] = lamp ? [lamp(p.x, -p.y), lamp(q.x, -q.y)] : [0, 0];
      const wall = [[p, 0], [q, 0], [q, h], [p, 0], [q, h], [p, h]] as const;
      for (const [v, y] of wall) {
        position.push(v.x, y, -v.y);
        normal.push(...n);
        shade.push(y === 0 ? 0 : 0.45);
        glow.push((v === p ? atP : atQ) * (y === 0 ? 1 : 0.3));
      }
    });
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  geometry.setAttribute("shade", new Float32BufferAttribute(shade, 1));
  geometry.setAttribute("glow", new Float32BufferAttribute(glow, 1));
  const material = new ShaderMaterial({
    transparent: true,
    uniforms: {
      ...litUniforms(), uLampColor: { value: new Color(color.sodium) }, uLamps: lampPower,
      uRoof: { value: new Color(color["ink-700"]) },
      uWall: { value: new Color(color["ink-800"]) },
    },
    vertexShader: /* glsl */ `
      attribute float shade; attribute float glow; varying vec3 vColor;
      uniform float uRise; uniform vec3 uLampColor; uniform float uLamps;
      uniform vec3 uRoof; uniform vec3 uWall; uniform vec3 uNight;
      ${lit} ${fade}
      void main() {
        // What is left of the evening comes from the west.
        float dusk = 0.75 + 0.5 * max(dot(normal, normalize(vec3(-0.8, 0.35, 0.3))), 0.0);
        vec3 base = shade > 0.9 ? uRoof * 1.22 : mix(uWall * 0.55, uWall * dusk * 1.3, shade * 2.0);
        vec3 c = base + lamps(position, normal) * (shade > 0.9 ? 0.16 : 0.62);
        c += uLampColor * glow * uLamps * 0.42;
        vColor = mix(uNight, c, nearness(position));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position * vec3(1.0, uRise, 1.0), 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor; uniform float uShown;
      void main() { gl_FragColor = vec4(vColor, uShown); 
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 2;
  return mesh;
}

const ROAD_WIDTH = [15, 12, 9, 5.5, 3.5];
const ROAD_LIGHT = [2.2, 1.8, 1.4, 0.95, 0.7];

/** Flat ribbons in metres, so streets have real width up close. */
export function streets(data: TownData): Mesh {
  const position: number[] = [];
  const tone: number[] = [];
  for (const row of data.roads) {
    const cls = row[0]!;
    const xy = decode(row, data.unit, 1);
    const w = ROAD_WIDTH[cls]! / 2;
    const n = xy.length / 2;
    const side: [number, number][] = Array.from({ length: n }, (_, i) => {
      const a = Math.max(0, i - 1) * 2;
      const b = Math.min(n - 1, i + 1) * 2;
      const [dx, dy] = [xy[b]! - xy[a]!, xy[b + 1]! - xy[a + 1]!];
      const len = Math.hypot(dx, dy) || 1;
      return [(-dy / len) * w, (dx / len) * w];
    });
    for (let i = 0; i < n - 1; i++) {
      const [px, py, qx, qy] = [xy[i * 2]!, xy[i * 2 + 1]!, xy[i * 2 + 2]!, xy[i * 2 + 3]!];
      const [s, t] = [side[i]!, side[i + 1]!];
      const corners = [
        [px - s[0], py - s[1]], [qx - t[0], qy - t[1]], [qx + t[0], qy + t[1]],
        [px - s[0], py - s[1]], [qx + t[0], qy + t[1]], [px + s[0], py + s[1]],
      ];
      for (const [x, y] of corners) {
        position.push(x!, 0.1, -y!);
        tone.push(ROAD_LIGHT[cls]! * LOOK.roads);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("tone", new Float32BufferAttribute(tone, 1));
  const mesh = new Mesh(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...litUniforms(), uRoad: { value: new Color(color["ink-700"]) } },
    vertexShader: /* glsl */ `
      attribute float tone; varying vec3 vPos; varying float vTone;
      void main() { vPos = position; vTone = tone; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vPos; varying float vTone; uniform vec3 uRoad; uniform float uShown;
      ${lit} ${fade}
      void main() {
        vec3 c = uRoad * vTone + lamps(vPos, vec3(0.0, 1.0, 0.0)) * 0.55;
        gl_FragColor = vec4(c, nearness(vPos) * uShown);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = 1;
  return mesh;
}

/** The light a shop throws on the street in front of it. */
export function pool(): Mesh<PlaneGeometry, ShaderMaterial> {
  const mesh = new Mesh(
    new PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uColor: { value: new Color() }, uPower: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vAt;
        void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vAt; uniform vec3 uColor; uniform float uPower;
        void main() {
          float d = length(vAt);
          gl_FragColor = vec4(uColor, uPower * pow(max(1.0 - d, 0.0), 2.4) * 0.3);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.position.y = 0.2;
  mesh.renderOrder = 1.5;
  return mesh;
}

/** The roads for 50 km around as threads of light: what the night picture turns into on the way down. */
export function web(data: { unit: number; roads: number[][] }): Line[] {
  const lines = highways(data);
  lines.forEach((line, i) => {
    line.u.uColor.value.set(color.sodium);
    line.u.uWidth.value *= 0.7;
    line.u.uReach.value = 52_000;
    line.layers.enable(GLOW);
    line.renderOrder = 0.5 + i * 0.01;
  });
  return lines;
}

/** Main roads between the towns, a constant width on screen. Only seen when the search widens. */
export function highways(data: Pick<RegionData, "unit" | "roads">): Line[] {
  const byClass = new Map<number, Segment[]>();
  for (const row of data.roads) {
    const cls = row[0]!;
    const xy = decode(row, data.unit, 1);
    const points = Array.from({ length: xy.length / 2 }, (_, i) => [xy[i * 2]!, 0, -xy[i * 2 + 1]!]);
    const all = byClass.get(cls);
    if (all) all.push(...polyline(points));
    else byClass.set(cls, polyline(points));
  }
  const tones = ["ink-400", "ink-400", "ink-700"] as const;
  return [...byClass].map(([cls, segments]) => {
    const line = new Line(segments, new Color(color[tones[cls] ?? "ink-700"]).multiplyScalar(LOOK.roads), { width: [2, 1.4, 1.2][cls] ?? 1, order: 3 });
    line.u.uOpacity.value = 0;
    return line;
  });
}
