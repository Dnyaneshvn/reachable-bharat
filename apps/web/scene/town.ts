/**
 * The night town (docs/DESIGN.md, "the calls lighting it up"). Plain three.js, loaded after first paint.
 *
 * It draws only while something is happening: a ringing call, a voice, a spring still settling. With nothing
 * live the loop stops, so a paused run costs nothing and really is still.
 */
import { Color, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Mesh } from "three";
import type { RegionData, TownData } from "@/lib/map/load.ts";
import { DASH, mark, sample } from "@/lib/mark/index.ts";
import { color, spring, type ColorToken } from "@/lib/tokens.ts";
import { buildings, focus, highways, lights, MAX_LIGHTS, pool, streets } from "./ground.ts";
import type { Layout } from "./labels.ts";
import { Line, polyline, viewport, type Segment } from "./line.ts";
import type { SceneModel, ShopView, ThreadView } from "./model.ts";
import { Follow } from "./spring.ts";

/** Where the story sits on screen, as fractions of the canvas: left, top, right, bottom. */
export type SafeArea = readonly [number, number, number, number];

export interface Shot {
  /** Fit these scene points… */
  points: { x: number; z: number }[];
  /** …into this part of the screen. */
  safe: SafeArea;
  /** Never closer than this, in metres of ground across the safe area. */
  minSpan: number;
  /** The camera's drift: part of the way towards this point. Small, so the rest of the search stays in view. */
  lean?: { x: number; z: number } | undefined;
}

const FOV = 28;
const PITCH = (50 * Math.PI) / 180;
const YAW = (-16 * Math.PI) / 180;
const MARK_PX = 42;
const MARK_PX_PHONE = 30;
const LEAN = 0.1;
/** How much of its strength a mark keeps when its shop is only roughly located. */
const SOFT = 0.55;

const tone = (t: ColorToken) => new Color(color[t]);
const LIVE = tone("sodium");
const STATE = {
  dialing: { mark: LIVE, light: 0.1, width: 1.3 },
  connected: { mark: LIVE, light: 1, width: 1.4 },
  yes: { mark: tone("leaf"), light: 0.95, width: 1.8 },
  no: { mark: tone("ink-400"), light: 0, width: 0.9 },
  unknown: { mark: tone("ink-300"), light: 0, width: 1.7 },
  unreached: { mark: tone("ink-400"), light: 0, width: 1 },
} as const;

class ShopLight {
  readonly line: Line;
  readonly pool = pool();
  readonly draw = new Follow(0, { omega: 2.6, damping: 1 });
  readonly light = new Follow(0, spring.data);
  readonly tint: Color;

  constructor(public view: ShopView, lift: number) {
    const m = mark(view.seed);
    const steps = 9;
    const count = m.strokes.length * 8;
    const segments: Segment[] = m.strokes.flatMap((stroke, i) =>
      stroke.turns.flatMap((turn, k) => {
        const n = i * 8 + k;
        const points = sample(turn, steps).map(([x, y]) => [x, 0, y]);
        return polyline(points, n / count, (n + 1) / count, !stroke.sketch ? 2 : k < 4 ? 0 : 1, stroke.sketch?.period ? 1 / stroke.sketch.period : 0);
      }),
    );
    this.tint = STATE[view.state].mark.clone();
    this.line = new Line(segments, this.tint, { width: 1.5, order: 20 });
    this.line.position.set(view.x, lift, view.z);
    this.pool.position.set(view.x, 0.2, view.z);
    this.pool.scale.setScalar(170);
  }

  aim(view: ShopView) {
    this.view = view;
    const look = STATE[view.state];
    // A mark appears only once the shop has been tried; it finishes only if somebody answered.
    this.draw.target = view.state === "unreached" || view.state === "dialing" ? 0 : 1;
    // A wide, weak light says "around here"; a bright one would point at a doorstep.
    this.light.target = look.light * (view.approx ? SOFT : 1);
    this.pool.scale.setScalar(view.approx ? 300 : 170);
    const u = this.line.u;
    u.uHalf.value = view.state === "unknown" ? 1 : 0;
    // In periods: each stroke has its own, so that it starts and ends on a dash.
    u.uDash.value.set(DASH, view.state === "unknown" ? 1 - DASH : 0);
    u.uOpacity.value = (view.state === "no" ? 0.8 : 1) * (view.approx ? SOFT : 1);
    u.uWidth.value = look.width;
  }

  step(dt: number): boolean {
    const goal = STATE[this.view.state].mark;
    const mix = 1 - Math.exp(-7 * dt);
    this.tint.lerp(goal, mix);
    const recolouring = Math.abs(this.tint.r - goal.r) + Math.abs(this.tint.g - goal.g) + Math.abs(this.tint.b - goal.b) > 0.004;
    if (!recolouring) this.tint.copy(goal);
    const drawing = this.draw.step(dt);
    const lighting = this.light.step(dt);
    return recolouring || drawing || lighting;
  }

  apply() {
    this.line.u.uDraw.value = this.draw.value;
    this.line.visible = this.draw.value > 0.001;
    this.line.u.uColor.value.copy(this.tint);
    this.pool.material.uniforms.uColor!.value.copy(this.tint);
    this.pool.material.uniforms.uPower!.value = this.light.value;
    this.pool.visible = this.light.value > 0.01;
  }
}

class Thread {
  readonly line: Line;
  readonly draw = new Follow(0, { omega: 5, damping: 1 });
  readonly glow = new Follow(0, spring.data);
  private phase = 0;
  private span: number;

  readonly points: Vector3[];

  constructor(public view: ThreadView, from: { x: number; z: number }, to: { x: number; z: number }) {
    const span = this.span = Math.hypot(to.x - from.x, to.z - from.z);
    const rise = Math.min(span * (view.kind === "referral" ? 0.34 : 0.2), 2600) + 10;
    const points = Array.from({ length: 49 }, (_, i) => {
      const t = i / 48;
      return [from.x + (to.x - from.x) * t, 14 + 4 * rise * t * (1 - t), from.z + (to.z - from.z) * t];
    });
    this.points = points.map(([x, y, z]) => new Vector3(x, y, z));
    this.line = new Line(polyline(points), LIVE, { width: 1.8, halo: true, order: view.kind === "referral" ? 12 : 14 });
    this.draw.target = 1;
  }

  aim(view: ThreadView, speaking: SceneModel["speaking"]) {
    this.view = view;
    const u = this.line.u;
    const { state } = view;
    const live = state === "dialing" || state === "connected";
    if (view.kind === "referral") {
      u.uColor.value.copy(tone("paper"));
      this.glow.target = 0.62;
      return;
    }
    u.uColor.value.copy(live ? LIVE : STATE[state].mark);
    this.glow.target = state === "dialing" ? 0.9 : live ? 1 : state === "yes" ? 0.9 : state === "unknown" ? 0.5 : 0.28;
    u.uDash.value.set(this.span / 56, state === "unknown" ? this.span / 56 : 0);
    // Light runs out to the shop while it rings or the agent talks, and back while the shopkeeper talks.
    u.uFlow.value = speaking === "shop" ? -1 : 1;
  }

  /** How strongly light is moving along it: 1 while ringing, less while somebody speaks. */
  private flowing(speaking: SceneModel["speaking"]): number {
    if (this.view.kind === "referral") return 0;
    if (this.view.state === "dialing") return 1;
    return this.view.state === "connected" && speaking ? 0.55 : 0;
  }

  step(dt: number, speaking: SceneModel["speaking"], calm: boolean): boolean {
    const flow = calm ? 0 : this.flowing(speaking);
    this.line.u.uPulse.value = flow;
    if (flow > 0) this.phase += dt * (this.view.state === "dialing" ? 1.05 : 0.8);
    const a = this.draw.step(dt);
    const b = this.glow.step(dt);
    return a || b || flow > 0;
  }

  /** `reach` is a mark's radius in metres: threads meet the mark's edge and leave its lines clear. */
  apply(reach: number) {
    const trim = Math.min(0.4, (reach * 0.92) / this.span);
    this.line.u.uTrim.value.set(this.view.kind === "referral" ? trim : 0, this.view.state !== "dialing" ? trim : this.view.approx ? trim * 0.45 : 0);
    this.line.u.uDraw.value = this.draw.value;
    this.line.u.uOpacity.value = this.glow.value;
    this.line.u.uPhase.value = this.phase % 1000;
  }
}

export interface TownOptions {
  town: TownData;
  /** Buildings to draw. Phones get fewer. */
  detail: number;
  /** No camera moves, no travelling light: prefers-reduced-motion, and stills. */
  calm: boolean;
  /** Light runs along a ringing thread. Off when scrolling drives the run: then the scene rests when the hand does. */
  flow: boolean;
  /** Called after every frame, so the names can follow. */
  onLayout(layout: Layout): void;
}

export class Town {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 1, 10);
  private shops = new Map<string, ShopLight>();
  private threads = new Map<string, Thread>();
  private roads: Line[] = [];
  private model: SceneModel | null = null;
  private shot: Shot | null = null;
  private size = { w: 1, h: 1 };
  private raf = 0;
  private last = 0;
  private held = false;
  private placed = false;
  private synced = false;
  private view;
  /** Extra height while crossing open country, so the road between the towns stays in sight. */
  private climb = new Follow(0, { omega: 3, damping: 1 }, 2);
  private places: RegionData["places"] = [];
  /** Frames drawn so far. Tests read it to prove the consent gate is really still. */
  frames = 0;

  constructor(private canvas: HTMLCanvasElement, private options: TownOptions) {
    // Behind a scrolling hand the camera has to keep up.
    const glide = options.flow ? spring.camera : { omega: 4, damping: 1 };
    this.view = {
      // Metres. A fifth of a pixel at the closest shot: nobody sees the last step, and the loop can stop.
      x: new Follow(0, glide, 0.2),
      z: new Follow(0, glide, 0.2),
      /** Log of the distance, so a pull-out to Baramati feels as even as a step across the street. */
      far: new Follow(Math.log(3000), glide, 5e-4),
      ox: new Follow(0, glide, 0.15),
      oy: new Follow(0, glide, 0.15),
    };
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
    this.renderer.setClearColor(new Color(color["ink-900"]));
    this.addTown(options.town);
  }

  addTown(town: TownData) {
    this.scene.add(streets(town), buildings(town, this.options.detail));
    this.wake();
  }

  addRegion(region: RegionData) {
    this.places = region.places;
    this.roads = highways(region);
    if (this.roads.length) this.scene.add(...this.roads);
    this.wake();
  }

  resize(w: number, h: number) {
    if (w === 0 || h === 0) return;
    this.size = { w, h };
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    viewport.value.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    if (this.shot) this.look(this.shot);
    for (const f of Object.values(this.view)) f.jump();
    this.wake();
  }

  sync(model: SceneModel) {
    this.model = model;
    const ids = new Set(model.shops.map((s) => s.id));
    const lines = new Set(model.threads.map((t) => t.id));
    // A replay that starts over has fewer shops than it ended with.
    for (const [id, shop] of this.shops) {
      if (ids.has(id) && shop.view.seed === model.shops.find((s) => s.id === id)!.seed) continue;
      this.scene.remove(shop.line, shop.pool);
      shop.line.dispose();
      this.shops.delete(id);
    }
    for (const [id, thread] of this.threads) {
      if (lines.has(id)) continue;
      this.scene.remove(thread.line);
      thread.line.dispose();
      this.threads.delete(id);
    }
    for (const view of model.shops) {
      let shop = this.shops.get(view.id);
      if (!shop) {
        shop = new ShopLight(view, 16);
        this.shops.set(view.id, shop);
        this.scene.add(shop.line, shop.pool);
      }
      // A shop called again starts from an empty window, not from its old answer.
      if (view.state === "dialing" && shop.view.state !== "dialing") shop.draw.jump(0);
      shop.aim(view);
    }
    for (const view of model.threads) {
      let thread = this.threads.get(view.id);
      if (!thread) {
        const to = this.shops.get(view.to)!.view;
        thread = new Thread(view, view.from ? this.shops.get(view.from)!.view : model.origin, to);
        this.threads.set(view.id, thread);
        this.scene.add(thread.line);
      }
      thread.aim(view, model.speaking);
    }
    if (this.options.calm || !this.synced) this.settle();
    this.synced = true;
    this.wake();
  }

  /** Cuts to the opening shot: the one the poster was taken from, so the canvas fades in over itself. */
  open(shot: Shot) {
    this.placed = false;
    this.look(shot);
    this.placed = true;
  }

  /** Points the camera. It glides there, or cuts if the visitor asked for less motion. */
  look(shot: Shot) {
    this.shot = shot;
    const { w, h } = this.size;
    const [l, t, r, b] = shot.safe;
    const [cos, sin] = [Math.cos(YAW), Math.sin(YAW)];
    const across = shot.points.map((p) => p.x * cos - p.z * sin);
    const deep = shot.points.map((p) => p.x * sin + p.z * cos);
    const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
    const span = (v: number[]) => Math.max(...v) - Math.min(...v);
    const [cx, cz] = [mid(across), mid(deep)];
    const perPx = Math.max(
      Math.max(span(across), shot.minSpan) / ((r - l) * w),
      (Math.max(span(deep), shot.minSpan * 0.5) * Math.sin(PITCH)) / ((b - t) * h),
    );
    const at = { x: cx * cos + cz * sin, z: -cx * sin + cz * cos };
    const to = shot.lean ?? at;
    this.view.x.target = at.x + (to.x - at.x) * LEAN;
    this.view.z.target = at.z + (to.z - at.z) * LEAN;
    this.view.far.target = Math.log((perPx * h) / (2 * Math.tan((FOV * Math.PI) / 360)));
    this.view.ox.target = ((l + r) / 2 - 0.5) * w;
    this.view.oy.target = ((t + b) / 2 - 0.5) * h;
    if (this.options.calm || !this.placed) for (const f of Object.values(this.view)) f.jump();
    this.wake();
  }

  /** Everything stops where it is: nothing is drawn again until `hold(false)`. */
  hold(held: boolean) {
    if (held && !this.held) {
      // One last frame, settled, so a half-drawn mark isn't what stays on screen.
      this.settle();
      for (const f of Object.values(this.view)) f.jump(f.value);
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.draw(0, true);
    }
    this.held = held;
    if (!held) this.wake();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      mesh.geometry?.dispose();
      if (mesh.material && !Array.isArray(mesh.material)) mesh.material.dispose();
    });
    this.renderer.dispose();
  }

  private settle() {
    for (const shop of this.shops.values()) {
      shop.draw.jump();
      shop.light.jump();
      shop.tint.copy(STATE[shop.view.state].mark);
    }
    for (const thread of this.threads.values()) {
      thread.draw.jump();
      thread.glow.jump();
    }
  }

  private wake() {
    if (this.raf || this.held) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    this.raf = 0;
    const dt = Math.min(0.1, Math.max(0, now - this.last) / 1000);
    this.last = now;
    if (this.draw(dt, false)) this.raf = requestAnimationFrame(this.tick);
  };

  private draw(dt: number, still: boolean): boolean {
    if (!this.model || !this.shot) return false;
    const speaking = this.model.speaking;
    let moving = false;
    for (const f of Object.values(this.view)) moving = f.step(dt) || moving;
    for (const s of this.shops.values()) moving = s.step(dt) || moving;
    for (const t of this.threads.values()) moving = t.step(dt, speaking, this.options.calm || !this.options.flow || still) || moving;

    const { w, h } = this.size;
    const { x, z, far, ox, oy } = this.view;
    this.climb.target = Math.max(0, Math.hypot(x.target - x.value, z.target - z.value) - 2000) * 1.1;
    if (this.options.calm || still) this.climb.jump(0);
    moving = this.climb.step(dt) || moving;
    const distance = Math.exp(far.value) + this.climb.value;
    const { camera } = this;
    const back = distance * Math.cos(PITCH);
    camera.position.set(x.value + back * Math.sin(YAW), distance * Math.sin(PITCH), z.value + back * Math.cos(YAW));
    camera.lookAt(x.value, 0, z.value);
    camera.near = distance * 0.15;
    camera.far = distance * 6;
    camera.setViewOffset(w, h, -ox.value, -oy.value, w, h);
    camera.updateMatrixWorld();

    // The drawn part of the town grows with the view, and widens enough to cover an off-centre shot.
    focus.value.set(x.value, z.value, distance * 0.82);
    const wide = Math.min(1, Math.max(0, (distance - 5000) / 7000));
    for (const line of this.roads) {
      line.u.uOpacity.value = wide;
      line.visible = wide > 0;
    }

    // A mark keeps its size on screen however far the camera is, so it stays readable.
    const metresPerPx = (2 * distance * Math.tan((FOV * Math.PI) / 360)) / h;
    const markPx = w < 760 ? MARK_PX_PHONE : MARK_PX;
    const lit = [...this.shops.values()].sort((a, b) => b.light.value - a.light.value);
    for (const shop of this.shops.values()) {
      shop.line.scale.setScalar(markPx * metresPerPx);
      shop.apply();
    }
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const shop = lit[i];
      lights.at.value[i]!.set(shop?.view.x ?? 0, 7, shop?.view.z ?? 0, shop?.light.value ?? 0);
      if (shop) lights.color.value[i]!.set(shop.tint.r, shop.tint.g, shop.tint.b);
    }
    for (const t of this.threads.values()) t.apply(markPx * metresPerPx);

    this.renderer.render(this.scene, camera);
    this.frames += 1;
    this.canvas.dataset.frames = String(this.frames);

    const at = new Vector3();
    const place = (x: number, z: number, y = 0) => {
      at.set(x, y, z).project(camera);
      return { x: ((at.x + 1) / 2) * w, y: ((1 - at.y) / 2) * h, behind: at.z > 1 };
    };
    const seen = ({ x, y }: { x: number; y: number }) => x > -80 && x < w + 80 && y > -80 && y < h + 80;
    this.options.onLayout({
      w, h,
      mark: { rx: markPx, ry: markPx * Math.sin(PITCH) },
      origin: place(this.model.origin.x, this.model.origin.z),
      shops: [...this.shops.values()].map(({ view }) => ({ id: view.id, state: view.state, approx: view.approx, ...place(view.x, view.z) })).filter(seen),
      // The word arrives with the thread, once the light has passed the middle.
      threads: [...this.threads.values()].map((t) => ({
        id: t.view.id, kind: t.view.kind, // The far end of a long thread can be behind the camera, where a projected point means nothing.
        points: t.points.map((p) => place(p.x, p.z, p.y)).filter((p) => !p.behind), drawn: t.draw.value > 0.5,
      })),
      // Towns and the villages on the way: only once the view is wide enough for them to mean anything.
      places: wide > 0.5 ? this.places.map((p, i) => ({ id: `place-${i}`, town: Boolean(p.town), ...place(p.x, -p.y) })).filter(seen) : [],
    });
    return moving && !still;
  }
}
