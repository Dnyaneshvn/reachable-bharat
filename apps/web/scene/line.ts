import {
  AdditiveBlending, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh,
  NormalBlending, ShaderMaterial, Vector2, type Color,
} from "three";

/**
 * One straight piece: from, to, where it lies along the whole line (0 to 1), which half it is in (2: left out
 * when only half is drawn), and how far
 * along its own stroke it starts and ends, in the line's units (for dashes).
 */
export type Segment = [
  ax: number, ay: number, az: number, bx: number, by: number, bz: number,
  t0: number, t1: number, half: 0 | 1 | 2, d0: number, d1: number,
];

/** Shared by every line, so a resize is one write. */
export const viewport = { value: new Vector2(1, 1) };

const vertex = /* glsl */ `
  attribute vec3 a; attribute vec3 b; attribute vec3 span; attribute vec2 dist;
  uniform vec2 uView; uniform float uWidth; uniform float uCore;
  varying float vT; varying float vAcross; varying float vHalf; varying float vDist; varying float vFar;
  void main() {
    vFar = length(mix(a, b, position.x).xz);
    vec4 pa = projectionMatrix * modelViewMatrix * vec4(a, 1.0);
    vec4 pb = projectionMatrix * modelViewMatrix * vec4(b, 1.0);
    vec2 dir = pb.xy / pb.w * uView - pa.xy / pa.w * uView;
    dir = length(dir) < 1e-4 ? vec2(1.0, 0.0) : normalize(dir);
    vec4 p = mix(pa, pb, position.x);
    // A hair of overlap hides the joints of a plain line. On a glowing one the overlap itself would show.
    float over = uCore < 0.9 ? 0.0 : 0.6;
    vec2 off = vec2(-dir.y, dir.x) * position.y * uWidth + dir * (position.x - 0.5) * over;
    p.xy += off / uView * p.w;
    vT = mix(span.x, span.y, position.x);
    vAcross = position.y;
    vHalf = span.z;
    vDist = mix(dist.x, dist.y, position.x);
    gl_Position = p;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity; uniform float uDraw; uniform float uCore;
  uniform vec2 uDash; uniform float uHalf; uniform float uPulse; uniform float uPhase; uniform float uFlow; uniform vec2 uTrim; uniform float uReach;
  varying float vT; varying float vAcross; varying float vHalf; varying float vDist; varying float vFar;
  void main() {
    if (vT < uTrim.x || vT > 1.0 - uTrim.y) discard;
    if (vT > uDraw || uHalf * vHalf > 1.5) discard;
    // x is the dash, y the gap. Every stroke starts on a dash, so short ones stay whole.
    if (uDash.y > 0.0 && vHalf < 0.5 && mod(vDist, uDash.x + uDash.y) > uDash.x) discard;
    float r = abs(vAcross);
    float body = 1.0 - smoothstep(uCore - 0.12, uCore + 0.12, r);
    float halo = uCore < 0.9 ? 0.26 * pow(1.0 - r, 2.0) : 0.0;
    float along = fract((uFlow >= 0.0 ? vT : 1.0 - vT) * 1.6 - uPhase);
    float packet = smoothstep(0.55, 0.97, along) * (1.0 - smoothstep(0.97, 1.0, along));
    float light = mix(1.0, 0.22 + 1.1 * packet, uPulse);
    gl_FragColor = vec4(uColor, (body + halo) * uOpacity * light * mix(1.0, 0.34, uHalf * vHalf) * (uReach > 0.0 ? 1.0 - smoothstep(0.35, 1.0, vFar / uReach) : 1.0));
    #include <colorspace_fragment>
  }
`;

const corner = [0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0];

export class Line extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  constructor(segments: Segment[], color: Color, options: { width: number; halo?: boolean; order?: number }) {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(corner, 3));
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    const a = new Float32Array(segments.length * 3);
    const b = new Float32Array(segments.length * 3);
    const span = new Float32Array(segments.length * 3);
    const dist = new Float32Array(segments.length * 2);
    segments.forEach((s, i) => {
      a.set([s[0], s[1], s[2]], i * 3);
      b.set([s[3], s[4], s[5]], i * 3);
      span.set([s[6], s[7], s[8]], i * 3);
      dist.set([s[9], s[10]], i * 2);
    });
    geometry.setAttribute("a", new InstancedBufferAttribute(a, 3));
    geometry.setAttribute("b", new InstancedBufferAttribute(b, 3));
    geometry.setAttribute("span", new InstancedBufferAttribute(span, 3));
    geometry.setAttribute("dist", new InstancedBufferAttribute(dist, 2));
    geometry.instanceCount = segments.length;

    const halo = options.halo ?? false;
    super(geometry, new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: halo ? AdditiveBlending : NormalBlending,
      uniforms: {
        uView: viewport,
        // The quad is wider than the line when it carries a halo; `uCore` is the line's share of it.
        uWidth: { value: halo ? options.width * 5 : options.width },
        uCore: { value: halo ? 0.2 : 0.9 },
        uColor: { value: color.clone() },
        uOpacity: { value: 1 },
        uDraw: { value: 1 },
        uDash: { value: new Vector2() },
        uHalf: { value: 0 },
        uPulse: { value: 0 },
        uPhase: { value: 0 },
        uFlow: { value: 1 },
        uTrim: { value: new Vector2() },
        /** Metres from the middle of the map at which it is gone. 0: never. */
        uReach: { value: 0 },
      },
    }));
    // The instances aren't in the base geometry's bounds, so three would cull lines that are on screen.
    this.frustumCulled = false;
    this.renderOrder = options.order ?? 10;
  }

  get u() {
    return this.material.uniforms as Record<
      "uWidth" | "uOpacity" | "uDraw" | "uHalf" | "uPulse" | "uPhase" | "uFlow" | "uReach", { value: number }
    > & { uColor: { value: Color }; uTrim: { value: Vector2 }; uDash: { value: Vector2 } };
  }

  override dispose() {
    super.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** Joins points into segments, with `t` running along each polyline from `t0` to `t1`. `unit` scales the dash distance. */
export function polyline(points: number[][], t0 = 0, t1 = 1, half: 0 | 1 | 2 = 0, unit = 1): Segment[] {
  const lengths = points.slice(1).map((p, i) => Math.hypot(...p.map((v, k) => v - points[i]![k]!)));
  const total = lengths.reduce((x, y) => x + y, 0) || 1;
  let run = 0;
  return lengths.map((len, i): Segment => {
    const start = run;
    const from = t0 + ((t1 - t0) * run) / total;
    run += len;
    const [p, q] = [points[i]!, points[i + 1]!];
    return [p[0]!, p[1]!, p[2]!, q[0]!, q[1]!, q[2]!, from, t0 + ((t1 - t0) * run) / total, half, start * unit, run * unit];
  });
}
