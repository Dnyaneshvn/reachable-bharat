/**
 * India at night behind the greetings (views/home/Hello.tsx). The point under the ringing phone is a real place, and the
 * lights are the real ones; those where the greeting's language is spoken are lit. One picture-sized quad and no
 * three.js: it is drawn when something changes, and all the time only while the phone rings on screen.
 */
import { color } from "@/lib/tokens.ts";
import type { Speaks } from "@/lib/speaks/index.ts";
import { PLACES, REGIONS, view } from "@/lib/speaks/where.ts";

const vertex = `#version 300 es
in vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }`;

/** A degree east for a degree north. */
const EAST = 0.94;

const fragment = `#version 300 es
precision highp float;
out vec4 pixel;
uniform sampler2D tLights, tWhere;
uniform vec2 uSize, uFocus, uCentre; uniform float uDpr, uZoom, uTime, uRing, uFlood, uPhone;
uniform float uLit[6], uMine[6];
// The stretch being travelled: both ends on the screen, how far along it the phone is, and how much of it shows.
uniform vec4 uLeg; uniform float uGone, uShown;
uniform vec3 uSodium, uPale, uAsh;
const vec4 BOX = vec4(66.0, 5.0, 98.0, 37.0);
// A degree east is shorter than a degree north; taken at 20 north for the whole picture.
const vec2 DEGREE = vec2(${EAST}, -1.0);
void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 place = uCentre + (p - uFocus) / (DEGREE * uZoom);
  vec2 uv = (place - BOX.xy) / (BOX.zw - BOX.xy);
  vec2 inside = smoothstep(0.0, 0.05, uv) * smoothstep(0.0, 0.05, 1.0 - uv);
  uv = vec2(uv.x, 1.0 - uv.y);
  float light = pow(texture(tLights, uv).r, 1.15) * inside.x * inside.y;
  float haze = textureLod(tLights, uv, 4.5).r * inside.x * inside.y;
  vec3 a = texture(tWhere, vec2(clamp(uv.x, 0.002, 0.998) * 0.5, uv.y)).rgb;
  vec3 b = texture(tWhere, vec2(0.5 + clamp(uv.x, 0.002, 0.998) * 0.5, uv.y)).rgb;
  float lit = a.r * uLit[0] + a.g * uLit[1] + a.b * uLit[2] + b.r * uLit[3] + b.g * uLit[4] + b.b * uLit[5];
  float mine = a.r * uMine[0] + a.g * uMine[1] + a.b * uMine[2] + b.r * uMine[3] + b.g * uMine[4] + b.b * uMine[5];

  // The phone's rings go out over the land, two together and a pause, and what they pass flares.
  float far = length(p - uFocus);
  float wave = 0.0;
  if (uRing > 0.0 && far < 560.0) {
    for (int i = 0; i < 2; i++) {
      float t = fract((uTime - float(i) * 0.32) / 2.4);
      float r = t * 520.0;
      float off = (far - r) / (16.0 + r * 0.05);
      wave += exp(-off * off) * (1.0 - t) * sqrt(1.0 - t);
    }
  }
  // Answered: the lights come up from the phone outwards, once.
  float up = 1.0 - smoothstep(uFlood - 160.0, uFlood, far);
  float crest = exp(-pow((far - uFlood + 60.0) / 70.0, 2.0)) * step(1.0, uFlood) * (1.0 - smoothstep(500.0, 1300.0, uFlood));

  float on = max(lit * (0.78 + 0.6 * up), mine * 0.5);
  vec3 lamp = mix(uSodium, uPale, smoothstep(0.55, 1.0, light) * 0.8);
  vec3 sum = uAsh * light * (0.3 + 0.5 * wave) * (1.0 - min(on, 1.0));
  sum += lamp * light * on * (1.0 + 1.6 * wave + 0.9 * crest);
  sum += uSodium * haze * on * (0.42 + 0.5 * wave + 0.6 * crest);
  sum += uSodium * on * 0.02 + uSodium * wave * 0.05 * (0.4 + lit);

  // The way to the next phone: behind the reader a line, before them dots, and a small ring at each end.
  if (uShown > 0.0) {
    vec2 along = uLeg.zw - uLeg.xy;
    float k = clamp(dot(p - uLeg.xy, along) / dot(along, along), 0.0, 1.0);
    float line = 1.0 - smoothstep(0.5, 1.4, length(p - uLeg.xy - along * k));
    float dots = step(0.55, fract(k * length(along) / 7.0));
    float ends = abs(min(length(p - uLeg.xy), length(p - uLeg.zw)) - 4.0);
    sum += uSodium * uShown * (line * mix(0.5 * dots, 0.85, step(k, uGone)) + (1.0 - smoothstep(0.6, 1.5, ends)) * 0.85);
  }

  // The words come first: it is darkest under the greetings, the heading and what the call says.
  vec2 q = p / uSize;
  float quiet = mix(
    mix(0.2, 1.0, smoothstep(0.24, 0.52, q.x)) * mix(1.0, 0.24, smoothstep(0.64, 0.7, q.x) * smoothstep(0.24, 0.34, q.y) * (1.0 - smoothstep(0.86, 0.94, q.y))),
    mix(0.34, 1.0, smoothstep(0.4, 0.72, q.x + 0.25 * (0.5 - q.y))) * mix(1.0, 0.3, smoothstep(0.46, 0.54, q.y)),
    uPhone);
  quiet *= smoothstep(mix(0.0, 0.14, uPhone), mix(0.3, 0.36, uPhone), q.y) * (1.0 - smoothstep(0.84, 1.0, q.y));
  // Clear where it is dark, so the page's own thread is seen through it.
  sum = min(sum * quiet, 1.0);
  pixel = vec4(sum, max(sum.r, max(sum.g, sum.b)));
}`;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

export interface Mood {
  /** Nobody has answered yet. */
  ringing: boolean;
  /** The language the calls are in, if somebody has. */
  mine: Speaks | null;
  /** The greeting that is level is the one answered in. */
  connected: boolean;
}

async function picture(name: string): Promise<ImageBitmap> {
  const res = await fetch(`/map/${name}.webp`);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return createImageBitmap(await res.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}

export class SpeechMap {
  #canvas: HTMLCanvasElement;
  #gl: WebGL2RenderingContext;
  #where: Record<string, WebGLUniformLocation | null> = {};
  #wheel: readonly Speaks[];
  #turn = 0;
  /** The turn that was last drawn. */
  #at = -1;
  #mood: Mood = { ringing: true, mine: null, connected: false };
  #answered = -Infinity;
  #seen = false;
  #calm: boolean;
  #raf = 0;
  /** How fine the picture is, and the pace it is drawn at: a device that falls behind gets a coarser one. */
  #fine = 1;
  #drawn = 0;
  #late = 0;
  #watch: IntersectionObserver;
  #size: ResizeObserver;

  /** Null where there is no WebGL 2: the greetings then stand on the plain night, as they do until this has loaded. */
  static async over(canvas: HTMLCanvasElement, wheel: readonly Speaks[], calm: boolean): Promise<SpeechMap | null> {
    const [lights, where] = await Promise.all([picture("speech-lights"), picture("speech-where")]);
    const gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "low-power" });
    return gl && canvas.isConnected ? new SpeechMap(canvas, gl, lights, where, wheel, calm) : null;
  }

  constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, lights: ImageBitmap, where: ImageBitmap, wheel: readonly Speaks[], calm: boolean) {
    this.#canvas = canvas;
    this.#gl = gl;
    this.#wheel = wheel;
    this.#calm = calm;
    const program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    for (const name of ["tLights", "tWhere", "uSize", "uFocus", "uCentre", "uDpr", "uZoom", "uTime", "uRing", "uFlood", "uLeg", "uGone", "uShown", "uPhone", "uLit", "uMine", "uSodium", "uPale", "uAsh"]) {
      this.#where[name] = gl.getUniformLocation(program, name);
    }
    for (const [unit, image] of [lights, where].entries()) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, unit ? gl.RGB8 : gl.R8, unit ? gl.RGB : gl.RED, gl.UNSIGNED_BYTE, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, unit ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
      if (!unit) gl.generateMipmap(gl.TEXTURE_2D);
      image.close();
    }
    const u = this.#where;
    gl.uniform1i(u.tLights!, 0);
    gl.uniform1i(u.tWhere!, 1);
    gl.uniform3fv(u.uSodium!, rgb(color.sodium));
    gl.uniform3fv(u.uPale!, rgb(color["ink-1"]));
    gl.uniform3fv(u.uAsh!, rgb(color["ink-3"]));
    this.#size = new ResizeObserver(() => this.#fit());
    this.#size.observe(canvas);
    this.#watch = new IntersectionObserver(([e]) => { this.#seen = e!.isIntersecting; this.#wake(); });
    this.#watch.observe(canvas);
    this.#fit();
  }

  turn(to: number) {
    this.#turn = to;
    this.#wake();
  }

  mood(next: Mood) {
    if (next.connected && !this.#mood.connected) this.#answered = performance.now();
    this.#mood = next;
    this.#wake();
  }

  dispose() {
    cancelAnimationFrame(this.#raf);
    this.#watch.disconnect();
    this.#size.disconnect();
    this.#gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  #fit() {
    const { clientWidth: w, clientHeight: h } = this.#canvas;
    // Lights are soft things: finer than this can't be seen, and costs.
    const dpr = Math.min(devicePixelRatio, 1.5) * this.#fine;
    this.#canvas.width = Math.round(w * dpr);
    this.#canvas.height = Math.round(h * dpr);
    this.#gl.viewport(0, 0, this.#canvas.width, this.#canvas.height);
    if (this.#seen) this.#draw(performance.now());
  }

  #wake() {
    if (this.#raf || !this.#seen) return;
    this.#raf = requestAnimationFrame((now) => {
      this.#raf = 0;
      const rings = !this.#calm && this.#mood.ringing;
      // Rings alone are slow: every second frame is enough for them.
      if (rings && this.#turn === this.#at && now - this.#drawn < 30) return this.#wake();
      this.#pace(now - this.#drawn);
      this.#draw(now);
      if (rings || (!this.#calm && now - this.#answered < 1700)) this.#wake();
    });
  }

  /** A dozen late frames, and it goes one step coarser. It doesn't go back: the change would be seen. */
  #pace(took: number) {
    if (took > 250) return;
    this.#late = Math.max(0, this.#late + (took > 40 ? 1 : -0.5));
    if (this.#late < 12 || this.#fine < 0.5) return;
    this.#late = 0;
    this.#fine *= 0.7;
    this.#fit();
  }

  #draw(now: number) {
    const [gl, u, { clientWidth: w, clientHeight: h }] = [this.#gl, this.#where, this.#canvas];
    this.#drawn = now;
    this.#at = this.#turn;
    const phone = w < 760;
    const seen = view(this.#wheel, this.#turn);
    const { ringing, mine, connected } = this.#mood;
    const since = this.#calm ? 1 : Math.min(1, Math.max(0, now - this.#answered) / 1600);
    gl.uniform2f(u.uSize!, w, h);
    gl.uniform1f(u.uDpr!, this.#canvas.width / w);
    // Under the ringing phone. On a phone that is at the very edge, so there the place has its own.
    const style = getComputedStyle(this.#canvas);
    const [fx, fy] = [w * Number(style.getPropertyValue("--fx")), h * Number(style.getPropertyValue("--fy"))];
    const zoom = seen.zoom * (phone ? 0.5 : Math.min(1.3, Math.max(0.7, w / 1440)));
    gl.uniform2f(u.uFocus!, fx, fy);
    gl.uniform2f(u.uCentre!, seen.lng, seen.lat);
    gl.uniform1f(u.uZoom!, zoom);
    gl.uniform1f(u.uTime!, now / 1000);
    gl.uniform1f(u.uRing!, ringing && !this.#calm ? 1 : 0);
    gl.uniform1f(u.uFlood!, connected ? (1 - (1 - since) ** 2) * 1500 : 0);
    // Half of a stretch each way from its middle, and gone soon after: at a place both are faint.
    const leg = Math.min(this.#wheel.length - 2, Math.max(0, Math.floor(this.#turn)));
    const ends = [leg, leg + 1].flatMap((i) => {
      const to = PLACES[this.#wheel[i]!];
      return [fx + (to.lng - seen.lng) * EAST * zoom, fy - (to.lat - seen.lat) * zoom];
    });
    const off = Math.abs(this.#turn - leg - 0.5);
    gl.uniform4fv(u.uLeg!, ends);
    gl.uniform1f(u.uGone!, this.#turn - leg);
    // English is no one place, so no way leads from it.
    const between = PLACES[this.#wheel[leg]!].name && PLACES[this.#wheel[leg + 1]!].name;
    gl.uniform1f(u.uShown!, this.#calm || !between ? 0 : Math.min(1, Math.max(0, (0.62 - off) / 0.3)));
    gl.uniform1f(u.uPhone!, phone ? 1 : 0);
    gl.uniform1fv(u.uLit!, seen.lit);
    gl.uniform1fv(u.uMine!, REGIONS.map((l) => (l === mine || mine === "en" ? 1 : 0)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
