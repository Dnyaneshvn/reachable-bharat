/**
 * India at night, from orbit. In kilometres, with Phaltan at the origin, y up and north at -z: the same axes as the
 * town, a thousand times smaller. So one camera serves both, and the lights of the one lie over the streets of the other.
 */
import {
  AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, ImageBitmapLoader, LinearFilter, Mesh, Points, Scene, ShaderMaterial, SphereGeometry,
  Texture, Vector3,
} from "three";
import { ORIGIN } from "@/lib/map/project.ts";
import { color } from "@/lib/tokens.ts";
import { GLOW } from "./glow.ts";

export const EARTH_KM = 6371;
/** west, south, east, north. As in scripts/bake-night.py. */
const INDIA = [45, -10, 113, 48] as const;
const MAHARASHTRA = [70.5, 14.5, 78.5, 21.5] as const;

const rad = Math.PI / 180;
const [sin0, cos0] = [Math.sin(ORIGIN.lat * rad), Math.cos(ORIGIN.lat * rad)];

/** A place on the Earth, `up` km above the sea. */
export function onEarth(lng: number, lat: number, up = 0, out = new Vector3()): Vector3 {
  const r = EARTH_KM + up;
  const [s, c, l] = [Math.sin(lat * rad), Math.cos(lat * rad), (lng - ORIGIN.lng) * rad];
  return out.set(r * c * Math.sin(l), r * (sin0 * s + cos0 * c * Math.cos(l)) - EARTH_KM, -r * (cos0 * s - sin0 * c * Math.cos(l)));
}

const CENTRE = new Vector3(0, -EARTH_KM, 0);

const night = /* glsl */ `
  varying vec2 vPlace;
  uniform sampler2D tLights; uniform sampler2D tNear; uniform sampler2D tGround;
  uniform vec4 uAll; uniform vec4 uPart; uniform float uClose; uniform float uLow; uniform float uShow; uniform float uGlow; uniform float uHush;
  uniform vec3 uNight; uniform vec3 uLand; uniform vec3 uDeep; uniform vec3 uSodium; uniform vec3 uPale;
  vec2 inBox(vec4 box) { return (vPlace - box.xy) / (box.zw - box.xy); }
  void main() {
    vec2 all = inBox(uAll);
    vec2 part = inBox(uPart);
    float light = texture2D(tLights, all).r;
    vec2 edge = smoothstep(vec2(0.0), vec2(0.12), part) * smoothstep(vec2(0.0), vec2(0.12), 1.0 - part);
    light = mix(light, texture2D(tNear, clamp(part, 0.0, 1.0)).r, edge.x * edge.y * uClose);
    float ground = texture2D(tGround, all).r;
    // The subcontinent is the subject: everything round it sinks into the dark, and with it the edge of the picture.
    vec2 off = (vPlace - vec2(80.0, 21.0)) / vec2(1.0, 0.92);
    float near = 1.0 - smoothstep(13.0, 27.0, length(off));
    light = pow(light, 1.25) * mix(0.05, 1.0, near);
    vec3 lamp = mix(uDeep, uSodium, smoothstep(0.04, 0.42, light));
    lamp = mix(lamp, uPale, smoothstep(0.62, 1.0, light)) * light;
    // Coming closer the eye adapts, or a town would be one white spot.
    lamp *= mix(1.0, 0.26, uLow) * uHush;
    vec3 land = mix(uNight, uLand, ground * (0.16 + 0.84 * near) * 0.5 * (1.0 - uLow));
    gl_FragColor = uGlow > 0.5 ? vec4(lamp * uShow * near, 1.0) : vec4(land + lamp, uShow);
    #include <colorspace_fragment>
  }`;

/** The air over the edge of the Earth, from how close each line of sight passes to the ground. */
const air = /* glsl */ `
  varying vec3 vAt; uniform vec3 uCentre; uniform vec3 uAir; uniform vec3 uHaze; uniform float uShow; uniform float uGlow;
  void main() {
    vec3 ray = normalize(vAt - cameraPosition);
    vec3 to = uCentre - cameraPosition;
    float along = dot(to, ray);
    float up = length(to - ray * along) - ${EARTH_KM.toFixed(1)};
    // One side each: the other side's exponential overflows, and infinity times nothing is not nothing.
    float rim = up > 0.0 ? exp(-up / 26.0) : exp(up / 95.0) * 0.5;
    float veil = up > 0.0 ? exp(-up / 90.0) * 0.2 : exp(up / 420.0) * 0.12;
    gl_FragColor = vec4(uAir * rim * 0.5 + uHaze * veil, uShow * mix(1.0, 0.35, uGlow));
    #include <colorspace_fragment>
  }`;

const place = /* glsl */ `
  attribute vec2 place; varying vec2 vPlace;
  void main() { vPlace = place; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

function patch(): BufferGeometry {
  const [w, s, e, n] = INDIA;
  const [across, down] = [136, 116];
  const position: number[] = [];
  const at: number[] = [];
  const index: number[] = [];
  const p = new Vector3();
  for (let j = 0; j <= down; j++) {
    for (let i = 0; i <= across; i++) {
      const [lng, lat] = [w + ((e - w) * i) / across, s + ((n - s) * j) / down];
      onEarth(lng, lat, 0, p);
      position.push(p.x, p.y, p.z);
      at.push(lng, lat);
      if (i === across || j === down) continue;
      const a = j * (across + 1) + i;
      index.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("place", new Float32BufferAttribute(at, 2));
  geometry.setIndex(index);
  return geometry;
}

const tone = (c: keyof typeof color) => new Color(color[c]);

export class Globe {
  readonly scene = new Scene();
  private lit: ShaderMaterial;
  private sky: ShaderMaterial;
  private stars: Points<BufferGeometry, ShaderMaterial>;
  readonly textures: Texture[];

  private constructor([lights, near, ground]: [Texture, Texture, Texture]) {
    this.textures = [lights, near, ground];
    // The rest of the planet: nothing but dark, so that it has an edge.
    const earth = new Mesh(new SphereGeometry(EARTH_KM - 14, 128, 96), new ShaderMaterial({
      uniforms: { uNight: { value: tone("ink-900") } },
      vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform vec3 uNight; void main() { gl_FragColor = vec4(uNight * 0.9, 1.0);\n#include <colorspace_fragment>\n}",
    }));
    earth.position.copy(CENTRE);
    earth.renderOrder = 0;
    // Dark there too: the glow of what is behind the Earth must not shine through it.
    this.lit = new ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false,
      uniforms: {
        tLights: { value: lights }, tNear: { value: near }, tGround: { value: ground },
        uAll: { value: INDIA }, uPart: { value: MAHARASHTRA }, uClose: { value: 0 }, uLow: { value: 0 }, uShow: { value: 1 }, uGlow: { value: 0 }, uHush: { value: 1 },
        uNight: { value: tone("ink-900") }, uLand: { value: tone("ink-400") },
        uDeep: { value: tone("marigold").multiplyScalar(0.75) }, uSodium: { value: tone("sodium") }, uPale: { value: tone("ink-1") },
      },
      vertexShader: place, fragmentShader: night,
    });
    const land = new Mesh(patch(), this.lit);
    land.renderOrder = 1;
    this.sky = new ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      uniforms: { uCentre: { value: CENTRE }, uAir: { value: new Color("#A9B4AE") }, uHaze: { value: tone("ink-400") }, uShow: { value: 1 }, uGlow: { value: 0 } },
      vertexShader: "varying vec3 vAt; void main() { vAt = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0); }",
      fragmentShader: air,
    });
    const shell = new Mesh(new SphereGeometry(EARTH_KM + 520, 96, 64), this.sky);
    shell.position.copy(CENTRE);
    shell.renderOrder = 2;
    this.stars = stars();
    for (const o of [land, shell]) o.layers.enable(GLOW);
    this.scene.add(this.stars, earth, land, shell);
  }

  static async load(): Promise<Globe> {
    const load = async (name: string) => {
      // Decoded off the main thread, already the right way up.
      const texture = new Texture(await new ImageBitmapLoader().setOptions({ imageOrientation: "flipY", colorSpaceConversion: "none" }).loadAsync(`/map/${name}.webp`));
      texture.flipY = false;
      texture.needsUpdate = true;
      texture.minFilter = LinearFilter;
      texture.generateMipmaps = false;
      return texture;
    };
    return new Globe(await Promise.all([load("night-india"), load("night-maharashtra"), load("ground-india")]));
  }

  /** All 0 to 1. `show`: how much is still seen. `close`: how much of the sharper picture to use. `low`, `high`: near the ground, in space. */
  set(show: number, close: number, low: number, high: number) {
    this.lit.uniforms.uLow!.value = low;
    this.lit.uniforms.uShow!.value = show;
    this.lit.uniforms.uClose!.value = close;
    this.sky.uniforms.uShow!.value = show * high;
    this.stars.material.uniforms.uShow!.value = high;
    this.stars.visible = high > 0;
  }

  /** How much of their light the lamps keep. Less where one town has to stand out among them. */
  hush(keep: number) {
    this.lit.uniforms.uHush!.value = keep;
  }

  /** The next picture is for the glow pass: lights only. */
  glow(on: boolean) {
    this.lit.uniforms.uGlow!.value = on ? 1 : 0;
    this.sky.uniforms.uGlow!.value = on ? 1 : 0;
  }

  dispose() {
    for (const t of this.textures) t.dispose();
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      mesh.geometry?.dispose();
      if (mesh.material && !Array.isArray(mesh.material)) mesh.material.dispose();
    });
  }
}

/** A few, faint, and always the same ones. */
function stars() {
  const position: number[] = [];
  const size: number[] = [];
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) {
    const [y, turn] = [next() * 2 - 1, next() * 2 * Math.PI];
    const r = Math.sqrt(1 - y * y);
    position.push(r * Math.cos(turn), y, r * Math.sin(turn));
    size.push(0.5 + next() ** 6 * 1.6);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("size", new Float32BufferAttribute(size, 1));
  const points = new Points(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: { uColor: { value: tone("ink-1") }, uShow: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float size; varying float vSize;
      void main() {
        vSize = size;
        // A direction, not a place: they don't move as the camera falls.
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
        gl_PointSize = 1.0 + size * 1.4;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uShow; varying float vSize;
      void main() { gl_FragColor = vec4(uColor, uShow * min(0.7, vSize * 0.42) * (1.0 - smoothstep(0.2, 0.5, distance(gl_PointCoord, vec2(0.5)))));
        #include <colorspace_fragment>
      }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = -1;
  return points;
}
