/** The dark, still part of the town: streets, buildings and the light that falls on them. */
import {
  AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Mesh, PlaneGeometry, ShaderMaterial,
  ShapeUtils, Vector2, Vector3, Vector4,
} from "three";
import { decode, type RegionData, type TownData } from "@/lib/map/load.ts";
import { color } from "@/lib/tokens.ts";
import { Line, polyline, type Segment } from "./line.ts";

export const MAX_LIGHTS = 8;
/** xyz is where, w is how bright. Shared by every building and street. */
export const lights = {
  at: { value: Array.from({ length: MAX_LIGHTS }, () => new Vector4()) },
  color: { value: Array.from({ length: MAX_LIGHTS }, () => new Vector3()) },
};
/** x, z and radius of the part of the town that is drawn. Beyond it everything sinks into the night. */
export const focus = { value: new Vector3(0, 0, 2000) };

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

const litUniforms = () => ({ uLight: lights.at, uLightColor: lights.color, uFocus: focus, uNight: { value: night } });

/** Storeys aren't in the data. A steady guess from the footprint keeps the skyline uneven but low. */
function height(area: number, i: number): number {
  const wobble = ((i * 2654435761) >>> 0) / 4294967296;
  return (area > 260 ? 7 : 3.6) + wobble * (area > 90 ? 6.5 : 2.6);
}

export function buildings(data: TownData, limit: number): Mesh {
  const position: number[] = [];
  const normal: number[] = [];
  const shade: number[] = [];
  const up = [0, 1, 0];
  data.buildings.slice(0, limit).forEach((row, i) => {
    const xy = decode(row, data.unit);
    const ring = Array.from({ length: xy.length / 2 }, (_, k) => new Vector2(xy[k * 2]!, xy[k * 2 + 1]!));
    const h = height(Math.abs(ShapeUtils.area(ring)), i);
    // y is north in the data and -z in the scene.
    for (const [a, b, c] of ShapeUtils.triangulateShape(ring, []) as [number, number, number][]) {
      for (const v of [ring[a]!, ring[b]!, ring[c]!]) {
        position.push(v.x, h, -v.y);
        normal.push(...up);
        shade.push(1);
      }
    }
    ring.forEach((p, k) => {
      const q = ring[(k + 1) % ring.length]!;
      const len = p.distanceTo(q) || 1;
      const n = [(q.y - p.y) / len, 0, (q.x - p.x) / len];
      const wall = [[p, 0], [q, 0], [q, h], [p, 0], [q, h], [p, h]] as const;
      for (const [v, y] of wall) {
        position.push(v.x, y, -v.y);
        normal.push(...n);
        shade.push(y === 0 ? 0 : 0.45);
      }
    });
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  geometry.setAttribute("shade", new Float32BufferAttribute(shade, 1));
  const material = new ShaderMaterial({
    uniforms: {
      ...litUniforms(),
      uRoof: { value: new Color(color["ink-700"]) },
      uWall: { value: new Color(color["ink-800"]) },
    },
    vertexShader: /* glsl */ `
      attribute float shade; varying vec3 vColor;
      uniform vec3 uRoof; uniform vec3 uWall; uniform vec3 uNight;
      ${lit} ${fade}
      void main() {
        // What is left of the evening comes from the west.
        float dusk = 0.75 + 0.5 * max(dot(normal, normalize(vec3(-0.8, 0.35, 0.3))), 0.0);
        vec3 base = shade > 0.9 ? uRoof * 1.22 : mix(uWall * 0.55, uWall * dusk * 1.3, shade * 2.0);
        vec3 c = base + lamps(position, normal) * (shade > 0.9 ? 0.16 : 0.62);
        vColor = mix(uNight, c, nearness(position));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() { gl_FragColor = vec4(vColor, 1.0); 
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
        tone.push(ROAD_LIGHT[cls]!);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("tone", new Float32BufferAttribute(tone, 1));
  const mesh = new Mesh(geometry, new ShaderMaterial({
    depthWrite: false,
    uniforms: { ...litUniforms(), uRoad: { value: new Color(color["ink-700"]) } },
    vertexShader: /* glsl */ `
      attribute float tone; varying vec3 vPos; varying float vTone;
      void main() { vPos = position; vTone = tone; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vPos; varying float vTone; uniform vec3 uRoad; uniform vec3 uNight;
      ${lit} ${fade}
      void main() {
        vec3 c = uRoad * vTone + lamps(vPos, vec3(0.0, 1.0, 0.0)) * 0.55;
        gl_FragColor = vec4(mix(uNight, c, nearness(vPos)), 1.0);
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

/** Main roads between the towns, a constant width on screen. Only seen when the search widens. */
export function highways(data: RegionData): Line[] {
  const byClass = new Map<number, Segment[]>();
  for (const row of data.roads) {
    const cls = row[0]!;
    const xy = decode(row, data.unit, 1);
    const points = Array.from({ length: xy.length / 2 }, (_, i) => [xy[i * 2]!, 0, -xy[i * 2 + 1]!]);
    byClass.set(cls, [...(byClass.get(cls) ?? []), ...polyline(points)]);
  }
  const tones = ["ink-400", "ink-400", "ink-700"] as const;
  return [...byClass].map(([cls, segments]) => {
    const line = new Line(segments, new Color(color[tones[cls] ?? "ink-700"]), { width: [2, 1.4, 1.2][cls] ?? 1, order: 3 });
    line.u.uOpacity.value = 0;
    return line;
  });
}
