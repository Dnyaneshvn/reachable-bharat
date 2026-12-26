/** Small moving and standing lights: a call's particles, the rings of a ringing phone, the street lamps. */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, PlaneGeometry, Points, ShaderMaterial, Vector3,
} from "three";
import { decode, type TownData } from "@/lib/map/load.ts";
import { color } from "@/lib/tokens.ts";
import { GLOW } from "./glow.ts";

/** x, z and radius of the part of the town that is drawn. Beyond it everything sinks into the night. */
export const focus = { value: new Vector3(0, 0, 2000) };
/** Pixels per CSS pixel of the picture being drawn: smaller in the glow pass. */
export const pixels = { value: 1 };

const hash = (i: number) => ((Math.imul(i, 2654435761) >>> 0) / 4294967296);

/** Light on its way along a street: grains that drift apart and catch up, not a dash that slides. */
export class Stream extends Points<BufferGeometry, ShaderMaterial> {
  private along: Float32Array;
  readonly length: number;
  private grains: number;

  constructor(private way: readonly Vector3[], tint: Color) {
    const along = new Float32Array(way.length);
    for (let i = 1; i < way.length; i++) along[i] = along[i - 1]! + way[i]!.distanceTo(way[i - 1]!);
    const length = along.at(-1) || 1;
    const count = Math.round(Math.min(240, Math.max(46, length / 7)));
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute("light", new BufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage));
    super(geometry, new ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uColor: { value: tint.clone() }, uPower: { value: 0 }, uPixels: pixels },
      vertexShader: /* glsl */ `
        attribute float light; varying float vLight; uniform float uPixels;
        void main() {
          vLight = light;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = max(1.0, (2.2 + 3.4 * light) * uPixels);
        }`,
      fragmentShader: /* glsl */ `
        varying float vLight; uniform vec3 uColor; uniform float uPower;
        void main() {
          float d = distance(gl_PointCoord, vec2(0.5)) * 2.0;
          float core = 1.0 - smoothstep(0.25, 1.0, d);
          gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.93, 0.8), 0.35 * vLight * core), core * vLight * uPower);
          #include <colorspace_fragment>
        }`,
    }));
    this.along = along;
    this.length = length;
    this.grains = count;
    this.frustumCulled = false;
    this.renderOrder = 16;
    this.layers.enable(GLOW);
  }

  /** `phase` counts trips from end to end. `from` and `to` are how much of the way is open, 0 to 1. */
  place(phase: number, from: number, to: number, metresPerPx: number) {
    const spots = this.geometry.getAttribute("position") as BufferAttribute;
    const lights = this.geometry.getAttribute("light") as BufferAttribute;
    const { way, along } = this;
    for (let i = 0; i < this.grains; i++) {
      const [a, b, c] = [hash(i + 1), hash(i + 977), hash(i + 5003)];
      // A few packets of grains with gaps between them, so that the direction can be read.
      const packet = Math.floor(a * 3) / 3 + (b ** 1.7) * 0.2;
      const t = (((packet + phase * (0.94 + 0.12 * c)) % 1) + 1) % 1;
      const open = t > from && t < to;
      lights.setX(i, open ? (0.35 + 0.65 * a) * (1 - b * 0.6) * Math.min(1, (t - from) * 14, (to - t) * 22) : 0);
      if (!open) continue;
      const at = t * this.length;
      let [lo, hi] = [1, way.length - 1];
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (along[mid]! < at) lo = mid + 1;
        else hi = mid;
      }
      const [p, q] = [way[lo - 1]!, way[lo]!];
      const k = (at - along[lo - 1]!) / (along[lo]! - along[lo - 1]! || 1);
      const [dx, dz] = [q.x - p.x, q.z - p.z];
      const side = ((c - 0.5) * 5 * metresPerPx) / (Math.hypot(dx, dz) || 1);
      spots.setXYZ(i, p.x + dx * k - dz * side, p.y + (q.y - p.y) * k, p.z + dz * k + dx * side);
    }
    spots.needsUpdate = lights.needsUpdate = true;
  }

  override dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** Rings that open on the ground: a phone ringing, or the buyer's own pulse. */
export class Ripple extends Mesh<PlaneGeometry, ShaderMaterial> {
  constructor(tint: Color, rings: number) {
    super(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uColor: { value: tint.clone() }, uPower: { value: 0 }, uPhase: { value: 0 }, uRings: { value: rings } },
      vertexShader: "varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        varying vec2 vAt; uniform vec3 uColor; uniform float uPower; uniform float uPhase; uniform float uRings;
        void main() {
          float r = length(vAt);
          float sum = 0.0;
          for (float i = 0.0; i < 3.0; i++) {
            if (i >= uRings) break;
            float out_ = fract(uPhase + i / uRings);
            float soft = fwidth(r) * 1.4;
            sum += (1.0 - smoothstep(soft, soft * 2.2, abs(r - (0.12 + 0.86 * out_)))) * pow(1.0 - out_, 1.6);
          }
          gl_FragColor = vec4(uColor, sum * uPower);
          #include <colorspace_fragment>
        }`,
    }));
    this.renderOrder = 15;
    this.layers.enable(GLOW);
    this.visible = false;
  }

  set(power: number, phase: number, radius: number) {
    this.visible = power > 0.01;
    this.material.uniforms.uPower!.value = power;
    this.material.uniforms.uPhase!.value = phase;
    this.scale.setScalar(radius);
  }

  override dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** Metres between lamps, by road class. Lanes and service roads have none. */
const LAMP_EVERY = [38, 44, 50, 78];
const LAMP_HIGH = 7;

/** Where the street lamps stand, x and z in turn. OpenStreetMap has none for Phaltan, so they are spaced by the road's class. */
export function lampSpots(town: TownData): Float32Array {
  const out: number[] = [];
  for (const row of town.roads) {
    const every = LAMP_EVERY[row[0]!];
    if (!every) continue;
    const xy = decode(row, town.unit, 1);
    let left = every * 0.5;
    let side = 1;
    for (let i = 0; i + 3 < xy.length; i += 2) {
      const [x, y, dx, dy] = [xy[i]!, xy[i + 1]!, xy[i + 2]! - xy[i]!, xy[i + 3]! - xy[i + 1]!];
      const len = Math.hypot(dx, dy);
      if (len < 0.5) continue;
      for (; left < len; left += every, side = -side) out.push(x + (dx * left) / len - ((dy / len) * 5 * side), -(y + (dy * left) / len + ((dx / len) * 5 * side)));
      left -= len;
    }
  }
  return new Float32Array(out);
}

/** How bright the lamps are: full on the way down, turned low once the calls are what matters. */
export const lampPower = { value: 0 };

/** The lamps themselves, and unless `bare`, the light each one drops on the street. */
export function lamps(spots: Float32Array, bare: boolean): (Points | Mesh)[] {
  const n = spots.length / 2;
  const position = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) position.set([spots[i * 2]!, LAMP_HIGH, spots[i * 2 + 1]!], i * 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  const fade = "uniform vec3 uFocus; float nearness(vec3 p) { return 1.0 - smoothstep(0.4, 1.0, distance(p.xz, uFocus.xy) / uFocus.z); }";
  const uniforms = { uColor: { value: new Color(color.sodium) }, uPower: lampPower, uFocus: focus, uPixels: pixels };
  const bulbs = new Points(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms,
    vertexShader: /* glsl */ `
      uniform float uPixels; varying float vNear; ${fade}
      void main() {
        vNear = nearness(position);
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * p;
        gl_PointSize = max(1.0, clamp(9000.0 / -p.z, 1.3, 3.4) * uPixels);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uPower; varying float vNear;
      void main() {
        gl_FragColor = vec4(uColor, (1.0 - smoothstep(0.3, 1.0, distance(gl_PointCoord, vec2(0.5)) * 2.0)) * uPower * vNear);
        #include <colorspace_fragment>
      }`,
  }));
  bulbs.frustumCulled = false;
  bulbs.renderOrder = 5;
  bulbs.userData.far = 95_000;
  bulbs.layers.enable(GLOW);
  if (bare) return [bulbs];

  const pools = new InstancedBufferGeometry();
  pools.setAttribute("position", new Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0, 1], 3));
  pools.setIndex([0, 1, 2, 2, 1, 3]);
  pools.setAttribute("spot", new InstancedBufferAttribute(spots, 2));
  pools.instanceCount = n;
  const ground = new Mesh(pools, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms,
    vertexShader: /* glsl */ `
      attribute vec2 spot; varying vec2 vAt; varying float vNear; ${fade}
      void main() {
        vAt = position.xz;
        vec3 p = vec3(spot.x + position.x * 24.0, 0.3, spot.y + position.z * 24.0);
        vNear = nearness(p);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vAt; varying float vNear; uniform vec3 uColor; uniform float uPower;
      void main() {
        gl_FragColor = vec4(uColor, pow(max(1.0 - length(vAt), 0.0), 2.0) * 0.34 * uPower * vNear);
        #include <colorspace_fragment>
      }`,
  }));
  ground.frustumCulled = false;
  ground.renderOrder = 1.4;
  // From higher up a pool of light is smaller than its lamp.
  ground.userData.far = 14_000;
  return [bulbs, ground];
}
