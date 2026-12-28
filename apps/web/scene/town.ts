/**
 * The night town (docs/DESIGN.md, "the calls lighting it up"). Loaded after first paint, run by `host.tsx`.
 *
 * It draws only while something is happening: a ringing call, a voice, a spring still settling. With nothing
 * live it asks for no more frames, so a paused run costs nothing and really is still.
 *
 * As the landing's `hero` it can also start in orbit (`fall.ts`), and its calls run along the streets.
 */
import { Color, PerspectiveCamera, Scene, Vector3, type Mesh, type Object3D, type PlaneGeometry, type ShaderMaterial, type WebGLRenderer } from "three";
import type { RegionData, TownData } from "@/lib/map/load.ts";
import { DASH, mark, sample } from "@/lib/mark/index.ts";
import { TOWN_REACH } from "@/lib/map/towns.ts";
import { color, spring, type ColorToken } from "@/lib/tokens.ts";
import { between, FALL_S, fallPose, orbitPose, type Pose } from "./fall.ts";
import type { Globe } from "./globe.ts";
import { GLOW, Glow } from "./glow.ts";
import { buildings, highways, lampLight, lights, MAX_LIGHTS, pool, rise, shown, streets, web } from "./ground.ts";
import type { Layout } from "./labels.ts";
import { focus, lampPower, lamps, lampSpots, pixels, Ripple, Stream } from "./lights.ts";
import { Line, polyline, viewport, type Segment } from "./line.ts";
import type { SceneModel, ShopView, ThreadView } from "./model.ts";
import type { Roads, Spot } from "./route.ts";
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

/** Lets the page answer a key or a click. */
const breathe = () => new Promise((done) => setTimeout(done));

const FOV = 28;
const PITCH = (50 * Math.PI) / 180;
const YAW = (-16 * Math.PI) / 180;
const MARK_PX = 42;
const MARK_PX_PHONE = 30;
const LEAN = 0.1;
/** What the country's lights keep of their strength while one town is the point. */
const HUSH = 0.5;
/** In orbit nothing moves more than a pixel between two of these, in ms. */
const SLOW_FRAME = 30;
/** How much of its strength a mark keeps when its shop is only roughly located. */
const SOFT = 0.55;

const tone = (t: ColorToken) => new Color(color[t]);
const LIVE = tone("sodium");
const STATE = {
  dialing: { mark: LIVE, light: 0.1, width: 1.3 },
  connected: { mark: LIVE, light: 1, width: 1.4 },
  yes: { mark: tone("leaf"), light: 0.95, width: 1.8 },
  no: { mark: tone("ink-400"), light: 0, width: 0.9 },
  unknown: { mark: tone("ink-2"), light: 0, width: 1.7 },
  unreached: { mark: tone("ink-400"), light: 0, width: 1 },
} as const;
/** Has it, over the limit: amber like a call, but an outline only, with no light of its own. */
const OVER = { mark: LIVE, light: 0, width: 1.2 } as const;
/** On the orbit, not yet called: a small light of its own, never a mark on a street. */
const RING = { mark: tone("ink-2"), light: 0.7, width: 1 } as const;
const looks = (view: ShopView) => (view.over ? OVER : view.ring && view.state === "unreached" ? RING : STATE[view.state]);

class ShopLight {
  readonly line: Line;
  readonly pool = pool();
  readonly draw = new Follow(0, { omega: 2.6, damping: 1 });
  readonly light = new Follow(0, spring.data);
  readonly tint: Color;
  private strength = 1;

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
    this.tint = looks(view).mark.clone();
    this.line = new Line(segments, this.tint, { width: 1.5, order: 20 });
    this.line.position.set(view.x, lift, view.z);
    this.pool.position.set(view.x, 0.2, view.z);
    this.pool.scale.setScalar(170);
  }

  aim(view: ShopView) {
    this.view = view;
    const look = looks(view);
    // The buyer can inspect preview marks before agreeing to any calls.
    const waiting = view.state === "unreached" || view.state === "dialing";
    this.draw.target = (view.ring || !view.preview) && waiting ? 0 : 1;
    // A wide, weak light says "around here"; a bright one would point at a doorstep. On the orbit, a small one.
    this.light.target = view.ring && waiting ? RING.light : view.preview && view.approx ? SOFT : look.light * (view.approx ? SOFT : 1);
    this.pool.scale.setScalar(view.approx ? 300 : view.ring ? 110 : 170);
    const u = this.line.u;
    u.uHalf.value = view.state === "unknown" ? 1 : 0;
    // In periods: each stroke has its own, so that it starts and ends on a dash.
    u.uDash.value.set(DASH, view.state === "unknown" ? 1 - DASH : 0);
    this.strength = (view.state === "no" ? 0.8 : 1) * (view.approx ? SOFT : 1);
    u.uWidth.value = look.width;
  }

  step(dt: number): boolean {
    const goal = looks(this.view).mark;
    const mix = 1 - Math.exp(-7 * dt);
    this.tint.lerp(goal, mix);
    const recolouring = Math.abs(this.tint.r - goal.r) + Math.abs(this.tint.g - goal.g) + Math.abs(this.tint.b - goal.b) > 0.004;
    if (!recolouring) this.tint.copy(goal);
    const drawing = this.draw.step(dt);
    const lighting = this.light.step(dt);
    return recolouring || drawing || lighting;
  }

  /** `near`: 0 while the town is too far below for a mark to mean anything. */
  apply(near: number) {
    this.line.u.uDraw.value = this.draw.value;
    this.line.u.uOpacity.value = this.strength * near;
    this.line.visible = this.draw.value > 0.001 && near > 0.01;
    this.line.u.uColor.value.copy(this.tint);
    this.pool.material.uniforms.uColor!.value.copy(this.tint);
    this.pool.material.uniforms.uPower!.value = this.light.value;
    this.pool.visible = this.light.value > 0.01;
  }
}

class Thread {
  readonly line: Line;
  readonly draw: Follow;
  private stream: Stream | null = null;
  private power = new Follow(0, { omega: 5, damping: 1 });
  /** Quick enough to follow syllables. Rests at 1, where nothing is measured. */
  private beat = new Follow(1, { omega: 26, damping: 1 });
  readonly glow = new Follow(0, spring.data);
  private phase = 0;
  private span: number;

  readonly points: Vector3[];

  /** `way`: the streets it follows. Without one it is an arc through the air. */
  constructor(public view: ThreadView, from: Spot, to: Spot, way: Spot[] | null, private hero: boolean) {
    this.draw = new Follow(0, { omega: way ? 3.4 : 5, damping: 1 });
    this.draw.target = 1;
    if (way) {
      const path = way.map((p) => new Vector3(p.x, 3, p.z));
      this.span = path.slice(1).reduce((sum, p, i) => sum + p.distanceTo(path[i]!), 0);
      this.points = evenly(path, this.span);
      this.line = new Line(polyline(path.map((p) => [p.x, p.y, p.z])), LIVE, { width: 2, order: 14 });
      this.line.layers.enable(GLOW);
      this.stream = new Stream(path, LIVE);
      return;
    }
    const span = this.span = Math.hypot(to.x - from.x, to.z - from.z);
    const rise = Math.min(span * (view.kind === "referral" ? 0.34 : 0.2), 2600) + 10;
    const points = Array.from({ length: 49 }, (_, i) => {
      const t = i / 48;
      return [from.x + (to.x - from.x) * t, 14 + 4 * rise * t * (1 - t), from.z + (to.z - from.z) * t];
    });
    this.points = points.map(([x, y, z]) => new Vector3(x, y, z));
    this.line = new Line(polyline(points), LIVE, { width: 1.8, halo: true, order: view.kind === "referral" ? 12 : 14 });
  }

  get parts() {
    return this.stream ? [this.line, this.stream] : [this.line];
  }

  aim(view: ThreadView, speaking: SceneModel["speaking"]) {
    this.view = view;
    const u = this.line.u;
    const { state } = view;
    const live = state === "dialing" || state === "connected";
    if (view.kind === "referral") {
      u.uColor.value.copy(tone("ink-1"));
      // One from another town crosses the whole picture.
      this.glow.target = this.span > 6000 && this.hero ? 0.26 : 0.62;
      return;
    }
    u.uColor.value.copy(live || view.over ? LIVE : STATE[state].mark);
    this.glow.target = state === "dialing" ? 0.9 : live ? 1 : state === "yes" ? 0.9 : view.over ? 0.55 : state === "unknown" ? 0.5 : 0.28;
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

  step(dt: number, speaking: SceneModel["speaking"], calm: boolean, loud: number | null): boolean {
    const flow = calm ? 0 : this.flowing(speaking);
    if (this.stream) {
      // Grains run out to the shop, and back while the shopkeeper talks.
      this.phase += dt * flow * 0.62 * this.line.u.uFlow.value;
      this.power.target = flow > 0 ? 0.55 + 0.45 * flow : 0;
      this.beat.target = flow > 0 && this.view.state === "connected" && loud !== null ? 0.35 + 1.15 * loud : 1;
      this.line.u.uPulse.value = 0;
    } else {
      this.line.u.uPulse.value = flow;
      if (flow > 0) this.phase += dt * (this.view.state === "dialing" ? 1.05 : 0.8);
    }
    const c = this.power.step(dt);
    const a = this.draw.step(dt);
    const b = this.glow.step(dt);
    const d = this.beat.step(dt);
    return a || b || c || d || flow > 0;
  }

  /** `reach` is a mark's radius in metres: threads meet the mark's edge and leave its lines clear. */
  apply(reach: number, near: number, metresPerPx: number) {
    const trim = Math.min(0.4, (reach * 0.92) / this.span);
    // A shop nobody has called yet has no mark to stop at: the line goes all the way to its spot.
    const marked = this.view.state !== "dialing" && this.view.state !== "unreached";
    this.line.u.uTrim.value.set(this.view.kind === "referral" ? trim : 0, marked ? trim : this.view.approx ? trim * 0.45 : 0);
    this.line.u.uDraw.value = this.draw.value;
    // Under the grains the line itself steps back.
    this.line.u.uOpacity.value = this.glow.value * near * (this.stream ? 1 - 0.55 * this.power.value : 1);
    this.line.visible = near > 0.01;
    if (!this.stream) {
      this.line.u.uPhase.value = this.phase % 1000;
      return;
    }
    this.stream.visible = this.power.value * near > 0.01;
    if (!this.stream.visible) return;
    this.stream.material.uniforms.uPower!.value = this.power.value * this.beat.value * near;
    this.stream.place(this.phase, 0, Math.min(this.draw.value, 1 - this.line.u.uTrim.value.y), metresPerPx);
  }

  settle() {
    this.draw.jump();
    this.glow.jump();
    this.power.jump();
    this.beat.jump();
  }

  dispose() {
    this.line.dispose();
    this.stream?.dispose();
  }
}

/** The same way in equal steps, for the names to steer clear of. */
function evenly(path: Vector3[], length: number, steps = 64): Vector3[] {
  const out: Vector3[] = [];
  let run = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const len = a.distanceTo(b);
    while (out.length <= steps && (out.length * length) / steps <= run + len + 1e-6) out.push(a.clone().lerp(b, Math.min(1, ((out.length * length) / steps - run) / len)));
    run += len;
  }
  return out;
}

const within = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z) < TOWN_REACH;

export interface TownOptions {
  town: TownData;
  /** Buildings to draw. Phones get fewer. */
  detail: number;
  /** No camera moves, no travelling light: prefers-reduced-motion, and stills. */
  calm: boolean;
  /** Light runs along a ringing thread. Off when scrolling drives the run: then the scene rests when the hand does. */
  flow: boolean;
  /** The landing: lamps in the streets, calls along them, and soft light round both. `lite`: for phones. */
  hero?: { lite: boolean } | undefined;
  /** Called after every frame, so the names can follow. */
  onLayout(layout: Layout): void;
  /** Frames are coming late. */
  onSlow?(): void;
  /** The camera has come down from orbit. */
  onArrive?(): void;
}

export class Town {
  readonly scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 1, 10);
  private shops = new Map<string, ShopLight>();
  private threads = new Map<string, Thread>();
  private roads: Line[] = [];
  private model: SceneModel | null = null;
  private shot: Shot | null = null;
  private size = { w: 1, h: 1 };
  private going = false;
  private last = 0;
  /** Until `ready`. */
  private held = true;
  private placed = false;
  private synced = false;
  private view;
  /** Extra height while crossing open country, so the road between the towns stays in sight. */
  private climb = new Follow(0, { omega: 3, damping: 1 }, 2);
  private places: RegionData["places"] = [];
  private gone = false;
  /** What there is no point in drawing from further than this, in metres to the point looked at. */
  private upTo: { part: Object3D; far: number }[] = [];
  /** How long frames have been taking lately, in seconds, and how many of them say so. */
  private slow = { mean: 1 / 60, frames: 0 };
  /** Seconds into the fall, or null once down. */
  private falling: number | null = null;
  private pace = 1;
  /** Seconds spent in orbit so far, or null when not there. */
  private orbiting: number | null = null;
  /** Where a fall began, if that wasn't the landing's own first picture. */
  private from: Pose | null = null;
  /** The buyer's town, in orbit. */
  private home = { x: new Follow(0, { omega: 1.6, damping: 1 }, 20), z: new Follow(0, { omega: 1.6, damping: 1 }, 20) };
  private spot: Mesh<PlaneGeometry, ShaderMaterial> | null = null;
  /** Pixels at the right and the bottom that something else covers. Shots are fitted into the rest. */
  private inset = { right: 0, bottom: 0 };
  private globe: Globe | null = null;
  private glow: Glow | null = null;
  private web: Line[] = [];
  private farRoads: Roads | null = null;
  /** By the middle of their town. */
  private streets: { at: Spot; roads: Roads }[] = [];
  private ringing: Ripple | null = null;
  /** Where the search asks to go next, until the buyer answers: a dashed way there, and a dashed ring round it. */
  private proposed: { key: string; way: Line; ring: Line } | null = null;
  /** The faint orbit the unlocated shops sit on. */
  private circled: { key: string; ring: Line } | null = null;
  private here: Ripple | null = null;
  private beat = 0;
  /** The mouse, -1 to 1 from the middle. Very lazy: the town leans, it doesn't swing. */
  private tilt = { x: new Follow(0, { omega: 1.8, damping: 1 }, 4e-3), y: new Follow(0, { omega: 1.8, damping: 1 }, 4e-3) };
  /** 0 to 1: how far the page has been scrolled away, which lifts the camera again. */
  private rising = new Follow(0, { omega: 7, damping: 1 }, 2e-3);
  /** Frames drawn so far. Tests read it to prove the consent gate is really still. */
  frames = 0;

  /** `ask` asks for one more frame. */
  constructor(private renderer: WebGLRenderer, private ask: () => void, private options: TownOptions) {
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
    renderer.setClearColor(new Color(color["ink-900"]));
    renderer.autoClear = false;
    if (options.hero) {
      this.glow = new Glow(!options.hero.lite);
      this.ringing = new Ripple(LIVE, 3);
      this.here = new Ripple(tone("marigold"), 2);
      this.spot = pool();
      this.spot.material.uniforms.uColor!.value.copy(tone("marigold"));
      this.spot.renderOrder = 15;
      this.spot.visible = false;
      this.scene.add(this.ringing, this.here, this.spot);
    }
  }

  /** In pieces, so that no part of it holds up the page for long. */
  async addTown(town: TownData) {
    const { hero, detail } = this.options;
    const add = async (...parts: Object3D[]) => {
      if (this.gone) return;
      this.scene.add(...parts);
      if (hero) this.upTo.push(...parts.map((part) => ({ part, far: part.userData.far ?? 75_000 })));
      await breathe();
    };
    const spots = hero && lampSpots(town);
    await add(streets(town));
    if (spots) await add(...lamps(spots, hero!.lite));
    const lamp = spots && !hero!.lite ? lampLight(spots) : undefined;
    for (let i = 0; i < detail && !this.gone; i += 1400) await add(buildings(town, i, Math.min(detail, i + 1400), lamp, hero?.lite));
    this.wake();
  }

  addRegion(region: RegionData) {
    // The hero has the wide roads already.
    this.roads = this.web.length ? [] : highways(region);
    if (this.roads.length) this.scene.add(...this.roads);
    this.wake();
  }

  /** The Earth to fall from. */
  addSky(globe: Globe) {
    this.globe = globe;
    this.wake();
  }

  /** The roads that its lights turn into, round one town. */
  addWeb(roads: { unit: number; roads: number[][] }) {
    const lines = web(roads);
    this.web.push(...lines);
    this.scene.add(...lines);
    this.wake();
  }

  /** The names on the map, in the order the page has them. */
  name(places: RegionData["places"]) {
    this.places = places;
    this.wake();
  }

  /** For calls inside the town around `at`. */
  addStreets(at: Spot, roads: Roads) {
    this.streets.push({ at, roads });
    // A call that began before they were here went through the air. It gets its streets now.
    for (const [id, thread] of this.threads) {
      if (thread.view.kind !== "call" || !within(thread.points[0]!, at)) continue;
      this.scene.remove(...thread.parts);
      thread.dispose();
      this.threads.delete(id);
    }
    if (this.model) this.sync(this.model);
  }

  /** For calls that leave the town. */
  addFarRoads(roads: Roads) {
    this.farRoads = roads;
  }

  /**
   * Gets everything onto the graphics card in small steps, so that the page can be typed in meanwhile. Done in one go
   * with the first frame it took a second (Intel i7, Radeon Pro 450, 25 Dec 2026).
   */
  async ready() {
    const { renderer: gl, camera, globe } = this;
    await this.addTown(this.options.town);
    for (const texture of globe?.textures ?? []) {
      gl.initTexture(texture);
      await breathe();
    }
    for (const scene of globe ? [globe.scene, this.scene] : [this.scene]) {
      await gl.compileAsync(scene, camera);
      if (this.glow) await this.glow.compile(gl, scene, camera);
    }
    if (this.gone) return;
    this.held = false;
    this.wake();
  }

  /** Back to orbit, and down. With `at`, holds there: the same number always gives the same picture. */
  fall(at?: number) {
    this.falling = at ?? 0;
    this.pace = at === undefined ? 1 : 0;
    this.beat = at ?? 0;
    this.wake();
  }

  /** Up to where all of India is in sight, and stays there, turning slowly. Called again, it turns to another town. */
  orbit(home: Spot) {
    if (!this.globe) return;
    this.home.x.target = home.x;
    this.home.z.target = home.z;
    if (this.orbiting === null || this.options.calm) for (const f of Object.values(this.home)) f.jump();
    this.orbiting ??= 0;
    this.falling = null;
    this.wake();
  }

  /** Down from there to where the shot says, in so many seconds. With 0 it is there. */
  land(seconds: number) {
    if (this.orbiting === null) return;
    this.from = seconds > 0 ? this.high() : null;
    this.orbiting = null;
    for (const f of Object.values(this.view)) f.jump();
    if (seconds > 0) {
      this.falling = 0;
      this.pace = FALL_S / seconds;
    }
    this.wake();
  }

  private high(): Pose {
    return orbitPose(this.options.calm ? 0 : this.orbiting ?? 0, { x: this.home.x.value, z: this.home.z.value }, this.size.w / this.size.h);
  }

  /** Draws now, so that the page can copy the picture or never shows an empty one. */
  now() {
    if (!this.held) this.draw(0, true);
    this.wake();
  }

  /** The visitor has something to do: be there at once, but without a cut. */
  skip() {
    if (this.falling !== null && this.pace > 0) this.pace = Math.max(this.pace, (FALL_S - this.falling) / 0.45);
  }

  lean(x: number, y: number) {
    if (this.options.calm) return;
    this.tilt.x.target = x;
    this.tilt.y.target = y;
    this.wake();
  }

  lift(part: number) {
    if (this.options.calm) return;
    this.rising.target = part;
    this.wake();
  }

  /** With `on`, whatever is moving keeps moving: only the edges of the picture change. */
  resize(w: number, h: number, inset = { right: 0, bottom: 0 }, on = false) {
    if (w === 0 || h === 0) return;
    const view = Object.values(this.view);
    const left = view.map((f) => f.value - f.target);
    this.size = { w, h };
    this.inset = inset;
    this.camera.aspect = w / h;
    if (this.shot) this.look(this.shot);
    view.forEach((f, i) => { if (on) f.value = f.target + left[i]!; else f.jump(); });
    this.wake();
  }

  sync(model: SceneModel) {
    this.model = model;
    const ids = new Set(model.shops.map((s) => s.id));
    const lines = new Set(model.threads.map((t) => t.id));
    // A replay that starts over has fewer shops than it ended with. Another run can use the same lead ids for other shops.
    const moved = new Set<string>();
    for (const [id, shop] of this.shops) {
      if (ids.has(id) && shop.view.seed === model.shops.find((s) => s.id === id)!.seed) continue;
      this.scene.remove(shop.line, shop.pool);
      shop.line.dispose();
      this.shops.delete(id);
      moved.add(id);
    }
    // A thread is drawn once, between two places: if either end is now another shop, it is drawn again.
    for (const [id, thread] of this.threads) {
      if (lines.has(id) && !moved.has(thread.view.to) && !(thread.view.from && moved.has(thread.view.from))) continue;
      this.scene.remove(...thread.parts);
      thread.dispose();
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
        const from = view.from ? this.shops.get(view.from)!.view : model.origin;
        // A call goes by the streets. A name passed on goes from mouth to mouth, over the roofs.
        // A shop on the orbit has no street to reach: its call goes over the roofs too.
        thread = new Thread(view, from, to, view.kind === "call" && !to.ring ? this.way(from, to) : null, Boolean(this.options.hero));
        this.threads.set(view.id, thread);
        this.scene.add(...thread.parts);
      }
      thread.aim(view, model.speaking);
    }
    this.propose(model);
    this.encircle(model);
    if (this.options.calm || !this.synced) this.settle();
    this.synced = true;
    this.wake();
  }

  /** Round the town at the orbit's radius: dashed and faint, so it reads as "somewhere around", not a road. */
  private encircle(model: SceneModel) {
    const r = model.orbit ?? 0;
    const key = r > 0 ? `${model.origin.x},${model.origin.z},${r}` : "";
    if ((this.circled?.key ?? "") === key) return;
    if (this.circled) {
      this.scene.remove(this.circled.ring);
      this.circled.ring.dispose();
      this.circled = null;
    }
    if (!key) return;
    const ring = new Line(polyline(Array.from({ length: 129 }, (_, i) => [r * Math.cos((i / 128) * Math.PI * 2), 0, r * Math.sin((i / 128) * Math.PI * 2)])), tone("ink-400"), { width: 1, order: 10 });
    ring.u.uDash.value.set(0.004, 0.006);
    ring.u.uOpacity.value = 0.55;
    ring.position.set(model.origin.x, 12, model.origin.z);
    this.circled = { key, ring };
    this.scene.add(ring);
  }

  /** Only on the story maps: the landing and the workspace say it in their own card, over a map that holds still. */
  private propose(model: SceneModel | null) {
    const at = model && !this.options.hero ? model.target : null;
    const key = at && model ? `${model.origin.x},${model.origin.z},${at.x},${at.z}` : "";
    if ((this.proposed?.key ?? "") === key) return;
    if (this.proposed) {
      this.scene.remove(this.proposed.way, this.proposed.ring);
      this.proposed.way.dispose();
      this.proposed.ring.dispose();
      this.proposed = null;
    }
    if (!at || !model) return;
    const { origin } = model;
    // Not called yet: dashed, and not in a call's colour.
    const span = Math.hypot(at.x - origin.x, at.z - origin.z);
    const rise = Math.min(span * 0.2, 2600) + 10;
    const way = new Line(polyline(Array.from({ length: 49 }, (_, i) => {
      const t = i / 48;
      return [origin.x + (at.x - origin.x) * t, 14 + 4 * rise * t * (1 - t), origin.z + (at.z - origin.z) * t];
    })), tone("ink-2"), { width: 1.2, order: 11 });
    way.u.uDash.value.set(span / 90, span / 90);
    way.u.uOpacity.value = 0.75;
    const ring = new Line(polyline(Array.from({ length: 65 }, (_, i) => [Math.cos((i / 64) * Math.PI * 2), 0, Math.sin((i / 64) * Math.PI * 2)])), tone("ink-2"), { width: 1.3, order: 11 });
    ring.u.uDash.value.set(0.17, 0.12);
    ring.position.set(at.x, 16, at.z);
    this.proposed = { key, way, ring };
    this.scene.add(way, ring);
  }

  private way(from: Spot, to: Spot): Spot[] | null {
    if (!this.options.hero) return null;
    const town = this.streets.find(({ at }) => within(from, at) && within(to, at));
    return (town?.roads ?? this.farRoads)?.route(from, to) ?? null;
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
    const size = this.size;
    const [w, h] = [size.w - this.inset.right, size.h - this.inset.bottom];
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
    this.view.far.target = Math.log((perPx * size.h) / (2 * Math.tan((FOV * Math.PI) / 360)));
    this.view.ox.target = ((l + r) / 2) * w - size.w / 2;
    this.view.oy.target = ((t + b) / 2) * h - size.h / 2;
    if (this.options.calm || !this.placed) for (const f of Object.values(this.view)) f.jump();
    this.wake();
  }

  /** Everything stops where it is: nothing is drawn again until `hold(false)`. */
  hold(held: boolean) {
    if (held && !this.held) {
      // One last frame, settled, so a half-drawn mark isn't what stays on screen.
      this.settle();
      for (const f of Object.values(this.view)) f.jump(f.value);
      this.going = false;
      this.draw(0, true);
    }
    this.held = held;
    if (!held) this.wake();
  }

  dispose() {
    this.held = this.gone = true;
    this.glow?.dispose();
    this.propose(null);
    this.globe?.dispose();
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      mesh.geometry?.dispose();
      if (mesh.material && !Array.isArray(mesh.material)) mesh.material.dispose();
    });
  }

  private settle() {
    for (const shop of this.shops.values()) {
      shop.draw.jump();
      shop.light.jump();
      shop.tint.copy(looks(shop.view).mark);
    }
    for (const thread of this.threads.values()) {
      thread.settle();
    }
  }

  wake() {
    if (this.held) return;
    if (!this.going) this.last = performance.now();
    this.going = true;
    this.ask();
  }

  /** One frame, if one is due. Called by the page's render loop. */
  tick(now: number) {
    if (!this.going || this.held) return;
    if (this.orbiting !== null && now - this.last < SLOW_FRAME) return this.ask();
    const dt = Math.min(0.25, Math.max(0, now - this.last) / 1000);
    this.last = now;
    if (this.orbiting === null) this.pacing(dt);
    this.going = this.draw(dt, false);
    if (this.going) this.ask();
  }

  /** A device that can't keep up gets a coarser picture, a step at a time, and not a jerky one. */
  private pacing(dt: number) {
    const { onSlow } = this.options;
    // The first frame after a rest, or one held up by the page, says nothing about the graphics card.
    if (!onSlow || dt < 0.004 || dt > 0.12) return;
    const { slow } = this;
    slow.mean += (dt - slow.mean) * 0.12;
    slow.frames += 1;
    // A new size stops everything for about 150 ms (26 Dec 2026). On the short way down from orbit that is worse than a few late frames.
    if (slow.frames < 24 || slow.mean < (this.from ? 0.036 : 0.0215)) return;
    this.slow = { mean: 1 / 60, frames: 0 };
    onSlow();
  }

  /** Puts a camera where the pose says. `unit`: metres in one of the scene's own. */
  private aim({ x, z, distance, pitch, yaw, ox, oy }: Pose, unit: number) {
    const { camera } = this;
    const { w, h } = this.size;
    const [far, tx, tz] = [distance / unit, x / unit, z / unit];
    const back = far * Math.cos(pitch);
    camera.position.set(tx + back * Math.sin(yaw), far * Math.sin(pitch), tz + back * Math.cos(yaw));
    camera.lookAt(tx, 0, tz);
    camera.near = far * 0.15;
    camera.far = far * 6;
    camera.setViewOffset(w, h, -ox * w, -oy * h, w, h);
    camera.updateMatrixWorld();
  }

  /** The Earth first, while it can be seen, and the town over it. */
  private paint(pose: Pose, globe: Globe | null) {
    const { renderer: gl, camera } = this;
    gl.clear();
    if (globe) {
      this.aim(pose, 1000);
      gl.render(globe.scene, camera);
      gl.clearDepth();
    }
    this.aim(pose, 1);
    gl.render(this.scene, camera);
  }

  /** Read while somebody talks on a call: how loud they are. */
  hear(loud: (() => number) | null) {
    this.voice = loud;
  }
  private voice: (() => number) | null = null;

  private draw(dt: number, still: boolean): boolean {
    if (!this.model || !this.shot) return false;
    const { calm, flow, hero } = this.options;
    const speaking = this.model.speaking;
    const loud = this.voice?.() ?? null;
    let moving = false;
    for (const f of Object.values(this.view)) moving = f.step(dt) || moving;
    // A call can start on the way down from orbit. Its thread waits until there are streets to run along.
    const late = this.from && this.falling !== null && this.falling < FALL_S * 0.86 ? 0 : dt;
    for (const s of this.shops.values()) moving = s.step(late) || moving;
    // Nothing is called until the camera is down.
    const quiet = calm || !flow || still;
    for (const t of this.threads.values()) moving = t.step(late, speaking, quiet, loud) || moving;
    for (const f of [this.tilt.x, this.tilt.y, this.rising]) moving = f.step(dt) || moving;

    const { w, h } = this.size;
    const { x, z, far, ox, oy } = this.view;
    this.climb.target = Math.max(0, Math.hypot(x.target - x.value, z.target - z.value) - 2000) * 1.1;
    if (calm || still) this.climb.jump(0);
    moving = this.climb.step(dt) || moving;
    const rest = Math.exp(far.value);
    let pose: Pose = { x: x.value, z: z.value, distance: rest + this.climb.value, pitch: PITCH, yaw: YAW, ox: ox.value / w, oy: oy.value / h };
    if (this.falling !== null) {
      this.falling += dt * this.pace;
      pose = fallPose(this.falling, pose, w / h, this.from ?? undefined);
      moving = this.pace > 0 || moving;
    }
    if (this.orbiting !== null) {
      this.orbiting += dt;
      for (const f of Object.values(this.home)) moving = f.step(dt) || moving;
      pose = this.high();
      moving = !calm || moving;
    }
    pose.distance *= 1 + 2.4 * this.rising.value ** 1.4;
    pose.yaw += this.tilt.x.value * 0.045;
    pose.pitch += this.tilt.y.value * 0.026;
    const { distance } = pose;

    // The drawn part of the town grows with the view, and widens enough to cover an off-centre shot.
    focus.value.set(pose.x, pose.z, distance * 0.82);
    const wide = hero?.lite ? between(distance, 12_000, 26_000) : Math.min(1, Math.max(0, (distance - 5000) / 7000));
    for (const line of this.roads) {
      line.u.uOpacity.value = wide;
      line.visible = wide > 0;
    }
    // From orbit to the street, each thing hands over to the next (metres to the point looked at).
    const near = hero ? between(distance / rest, 5, 1.7) : 1;
    shown.value = hero ? between(distance, 75_000, 24_000) : 1;
    rise.value = hero ? between(distance, 24_000, 7000) : 1;
    lampPower.value = hero ? between(distance, 95_000, 30_000) * (0.55 + 0.45 * between(distance / rest, 1.3, 4)) : 0;
    const webbed = wide * between(distance, 420_000, 110_000);
    for (const line of this.web) {
      line.u.uOpacity.value = webbed * 0.85;
      line.visible = webbed > 0.01;
    }
    // Measured from where the camera comes to rest: in a narrow window a long call is seen from so high that the Earth would come back over the streets.
    const haze = Math.max(20_000, rest * 1.6);
    const orbit = between(distance, haze, Math.max(120_000, haze * 3));
    const globe = orbit > 0.004 ? this.globe : null;
    globe?.set(orbit, between(distance, 3.6e6, 8e5), between(distance, 3e6, 4.5e5), between(distance, 3e5, 1.8e6));

    globe?.hush(this.orbiting !== null ? HUSH : this.from ? HUSH + (1 - HUSH) * Math.min(1, (this.falling ?? 0) / (FALL_S * 0.4)) : 1);

    for (const { part, far } of this.upTo) part.visible = distance < far;

    // A mark keeps its size on screen however far the camera is, so it stays readable.
    const metresPerPx = (2 * distance * Math.tan((FOV * Math.PI) / 360)) / h;
    const markPx = w < 760 ? MARK_PX_PHONE : MARK_PX;
    const lit = [...this.shops.values()].sort((a, b) => b.light.value - a.light.value);
    for (const shop of this.shops.values()) {
      shop.line.scale.setScalar(markPx * metresPerPx);
      shop.apply(near);
    }
    if (this.proposed) this.proposed.ring.scale.setScalar(markPx * metresPerPx * 0.8);
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const shop = lit[i];
      lights.at.value[i]!.set(shop?.view.x ?? 0, 7, shop?.view.z ?? 0, shop?.light.value ?? 0);
      if (shop) lights.color.value[i]!.set(shop.tint.r, shop.tint.g, shop.tint.b);
    }
    for (const t of this.threads.values()) t.apply(markPx * metresPerPx, near, metresPerPx);
    moving = this.ripple(dt, near, metresPerPx, quiet) || moving;

    // Shared by all the maps on the page, so set for every frame.
    const gl = this.renderer;
    const dpr = gl.getPixelRatio();
    viewport.value.set(w / 2, h / 2);
    pixels.value = dpr;
    this.paint(pose, globe);
    const { camera } = this;
    this.glow?.render(gl, this.frames % 97, () => {
      camera.layers.set(GLOW);
      globe?.glow(true);
      pixels.value = dpr / 3;
      // A line is thinner than a pixel of the small picture: twice as wide, it still counts.
      viewport.value.set(w / 4, h / 4);
      this.paint(pose, globe);
      globe?.glow(false);
      camera.layers.set(0);
    });
    this.frames += 1;
    gl.domElement.dataset.frames = String(this.frames);

    const at = new Vector3();
    const place = (x: number, z: number, y = 0) => {
      at.set(x, y, z).project(camera);
      return { x: ((at.x + 1) / 2) * w, y: ((1 - at.y) / 2) * h, behind: at.z > 1 };
    };
    const seen = ({ x, y }: { x: number; y: number }) => x > -80 && x < w + 80 && y > -80 && y < h + 80;
    if (this.falling !== null && this.falling >= FALL_S && this.pace > 0) {
      this.falling = null;
      this.from = null;
      this.options.onArrive?.();
    }
    const { target } = this.model;
    this.options.onLayout({
      w, h,
      mark: { rx: markPx, ry: markPx * Math.sin(PITCH) },
      origin: this.orbiting === null ? place(this.model.origin.x, this.model.origin.z) : place(this.home.x.value, this.home.z.value),
      shops: [...this.shops.values()].map(({ view }) => ({ id: view.id, state: view.state, preview: !!view.preview, approx: view.approx, ...place(view.x, view.z) })).filter(seen),
      // The word arrives with the thread, once the light has passed the middle.
      threads: [...this.threads.values()].map((t) => ({
        id: t.view.id, kind: t.view.kind, // The far end of a long thread can be behind the camera, where a projected point means nothing.
        points: t.points.map((p) => place(p.x, p.z, p.y)).filter((p) => !p.behind), drawn: t.draw.value > 0.5 && near > 0.5,
      })),
      // Towns and the villages on the way: only once the view is wide enough for them to mean anything.
      places: this.places.map((p, i) => ({ id: `place-${i}`, town: p.town, area: p.area, asked: p.area && target ? Math.hypot(p.x - target.x, -p.y - target.z) < 600 : false, ...place(p.x, -p.y) })).filter((p) => (p.area ? near > 0.5 : wide > 0.5) && seen(p)),
    });
    return moving && !still;
  }

  /** Rings where a phone rings, and a slow pulse where the buyer is until somebody talks. */
  private ripple(dt: number, near: number, metresPerPx: number, quiet: boolean): boolean {
    if (!this.ringing || !this.here || !this.model) return false;
    const call = this.model.threads.find((t) => t.kind === "call" && t.state === "dialing");
    const shop = call?.status === "ringing" ? this.shops.get(call.to)?.view : undefined;
    const waiting = !this.model.threads.some((t) => t.state === "connected" || t.state === "yes");
    const on = !quiet && near > 0;
    if (on && (shop || waiting)) this.beat += dt;
    if (shop) this.ringing.position.set(shop.x, 1, shop.z);
    this.ringing.set(shop && on ? near * 0.6 : 0, this.beat * 0.55, 74 * metresPerPx);
    this.here.position.set(this.model.origin.x, 1, this.model.origin.z);
    this.here.set(on && waiting ? near * 0.6 : 0, this.beat * 0.4, 46 * metresPerPx);
    // From orbit the whole town is one warm point.
    const high = this.orbiting !== null ? 1 : this.from ? Math.max(0, 1 - (this.falling ?? FALL_S) / (FALL_S * 0.45)) : 0;
    if (this.spot) {
      this.spot.visible = high > 0.01;
      this.spot.material.uniforms.uPower!.value = high * 5;
      this.spot.position.set(this.home.x.value, 0, this.home.z.value);
      this.spot.scale.setScalar(26 * metresPerPx);
    }
    if (high > 0) {
      if (!quiet) this.beat += dt;
      this.here.position.set(this.home.x.value, 1, this.home.z.value);
      this.here.set(high * 0.55, quiet ? 0.45 : this.beat * 0.3, 34 * metresPerPx);
    }
    return on && (Boolean(shop) || waiting);
  }
}
