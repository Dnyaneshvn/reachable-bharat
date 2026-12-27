/**
 * The soft light round lamps and threads, a vignette and a little grain. Only what is on the `GLOW` layer is drawn into
 * the small picture that gets blurred, so a white word or a pale roof can never bloom.
 */
import {
  CustomBlending, HalfFloatType, Mesh, OneFactor, OneMinusSrcAlphaFactor, OneMinusSrcColorFactor, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
  Vector2, WebGLRenderTarget, type Camera, type Texture, type WebGLRenderer,
} from "three";

export const GLOW = 1;

/**
 * How much of each blur is laid over the town, and how bright the plain streets are. The wide glow at 0.62 (`today`)
 * hazed the whole map like fog, so `clean` is the default since 27 Dec 2026; `roads` makes up for the light the wide
 * glow gave. The other two stay, to switch back without a code change.
 */
export const LOOKS = {
  clean: { close: 0.34, wide: 0.15, roads: 1.2 },
  medium: { close: 0.34, wide: 0.3, roads: 1 },
  today: { close: 0.34, wide: 0.62, roads: 1 },
} as const;

export type LookName = keyof typeof LOOKS;

/** Clean, unless `name` is one of the others. */
export function lookOf(name: string | undefined): (typeof LOOKS)[LookName] {
  const key = name?.trim().toLowerCase() ?? "";
  return Object.hasOwn(LOOKS, key) ? LOOKS[key as LookName] : LOOKS.clean;
}

// Spelled out in full, so that Next writes the value into the page when it builds it.
export const LOOK = lookOf(process.env.NEXT_PUBLIC_MAP_LOOK);

const hash = "float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }";

const quad = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

const blur = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tFrom; uniform vec2 uStep;
  void main() {
    vec3 sum = texture2D(tFrom, vUv).rgb * 0.227;
    sum += (texture2D(tFrom, vUv + uStep * 1.385).rgb + texture2D(tFrom, vUv - uStep * 1.385).rgb) * 0.316;
    sum += (texture2D(tFrom, vUv + uStep * 3.231).rgb + texture2D(tFrom, vUv - uStep * 3.231).rgb) * 0.0703;
    gl_FragColor = vec4(sum, 1.0);
  }`;

const light = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tClose; uniform sampler2D tWide;
  ${hash}
  void main() {
    vec3 light = texture2D(tClose, vUv).rgb * ${LOOK.close.toFixed(3)} + texture2D(tWide, vUv).rgb * ${LOOK.wide.toFixed(3)};
    // Softly capped as a whole, so that amber stays amber where it is strong.
    float most = max(max(light.r, light.g), max(light.b, 1e-5));
    light *= 0.8 * (1.0 - exp(-most * 1.1)) / most;
    // A wide glow has fewer steps than the screen has rows. A little noise keeps them from showing as bands.
    gl_FragColor = vec4(pow(light, vec3(1.0 / 2.2)) + (hash(gl_FragCoord.xy) - 0.5) / 128.0, 1.0);
  }`;

const finish = /* glsl */ `
  varying vec2 vUv; uniform float uSeed; uniform vec2 uSize;
  ${hash}
  void main() {
    float dark = smoothstep(0.36, 0.78, length((vUv - 0.5) * vec2(1.0, 0.9))) * 0.5;
    float grain = (hash(floor(vUv * uSize) + uSeed) - 0.5) * 0.028;
    // The grain adds a little light or takes a little away; the vignette only takes.
    gl_FragColor = vec4(vec3(max(grain, 0.0)), dark + max(-grain, 0.0));
  }`;

export class Glow {
  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mesh = new Mesh(new PlaneGeometry(2, 2));
  private lit = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });
  private spare = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false });
  private wide = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false });
  private wideSpare = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false });
  private blur = new ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: quad, fragmentShader: blur, uniforms: { tFrom: { value: null }, uStep: { value: new Vector2() } } });
  /** Laid over like a second slide in the projector: it brightens the dark and can't push a bright line to white. */
  private light = new ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcColorFactor,
    vertexShader: quad, fragmentShader: light, uniforms: { tClose: { value: this.lit.texture }, tWide: { value: this.wide.texture } },
  });
  private finish = new ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: quad, fragmentShader: finish,
    uniforms: { uSeed: { value: 0 }, uSize: { value: new Vector2(1, 1) } },
  });
  private at = new Vector2();

  /** `bloom: false` keeps the vignette and the grain, for phones. */
  constructor(private bloom: boolean) {
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  /** Drawn into a texture a material is another program: no gamma. */
  async compile(gl: WebGLRenderer, scene: Scene, camera: Camera) {
    if (!this.bloom) return;
    gl.setRenderTarget(this.lit);
    const done = gl.compileAsync(scene, camera);
    gl.setRenderTarget(null);
    await done;
  }

  /** `draw` puts the lights into whatever target is current. */
  render(gl: WebGLRenderer, seed: number, draw: () => void) {
    const { x: w, y: h } = gl.getDrawingBufferSize(this.at);
    this.finish.uniforms.uSize!.value.set(w, h);
    this.finish.uniforms.uSeed!.value = seed;
    if (this.bloom) {
      const [sw, sh] = [Math.max(4, w >> 2), Math.max(4, h >> 2)];
      if (this.lit.width !== sw || this.lit.height !== sh) {
        for (const t of [this.lit, this.spare]) t.setSize(sw, sh);
        for (const t of [this.wide, this.wideSpare]) t.setSize(Math.max(4, sw >> 2), Math.max(4, sh >> 2));
      }
      gl.setRenderTarget(this.lit);
      gl.setClearAlpha(0);
      gl.clear();
      draw();
      gl.setClearAlpha(1);
      this.pass(gl, this.lit.texture, this.wideSpare, 4 / sw, 0);
      this.pass(gl, this.wideSpare.texture, this.wide, 0, 4 / sh);
      this.pass(gl, this.wide.texture, this.wideSpare, 6 / sw, 0);
      this.pass(gl, this.wideSpare.texture, this.wide, 0, 6 / sh);
      this.pass(gl, this.wide.texture, this.wideSpare, 9 / sw, 0);
      this.pass(gl, this.wideSpare.texture, this.wide, 0, 9 / sh);
      this.pass(gl, this.lit.texture, this.spare, 1 / sw, 0);
      this.pass(gl, this.spare.texture, this.lit, 0, 1 / sh);
      gl.setRenderTarget(null);
      this.mesh.material = this.light;
      gl.render(this.scene, this.camera);
    }
    this.mesh.material = this.finish;
    gl.render(this.scene, this.camera);
  }

  private pass(gl: WebGLRenderer, from: Texture, to: WebGLRenderTarget, x: number, y: number) {
    this.blur.uniforms.tFrom!.value = from;
    this.blur.uniforms.uStep!.value.set(x, y);
    this.mesh.material = this.blur;
    gl.setRenderTarget(to);
    gl.render(this.scene, this.camera);
  }

  dispose() {
    for (const t of [this.lit, this.spare, this.wide, this.wideSpare]) t.dispose();
    this.blur.dispose();
    this.light.dispose();
    this.finish.dispose();
    this.mesh.geometry.dispose();
  }
}
