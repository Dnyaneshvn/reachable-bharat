import { PerspectiveCamera, WebGLRenderer } from "three";
import { MAPPED, type At } from "@/lib/map/towns.ts";
import { color } from "@/lib/tokens.ts";
import { orbitPose } from "./fall.ts";
import { Globe, onEarth } from "./globe.ts";
import { GLOW, Glow } from "./glow.ts";

const towns = [...Object.values(MAPPED), { lat: 11.018, lng: 76.968 }]; // Gandhipuram, recorded Coimbatore search

export function orbitFrame(seconds: number, phone: boolean, still: boolean) {
  return {
    pose: orbitPose(still ? 0 : seconds, { x: 0, z: 0 }, phone ? 0.6 : 1.6),
    phase: still ? 1 : (seconds + 2) % 9,
  };
}

/** Orbit only. Keep /app's lens and distance and move the optical centre into the space beside the form. */
export async function orbit(canvas: HTMLCanvasElement, overlay: HTMLCanvasElement, signal: AbortSignal) {
  const earth = await Globe.load();
  if (signal.aborted) { earth.dispose(); return; }
  const ctx = overlay.getContext("2d")!;
  const gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  gl.autoClear = false;
  gl.setClearColor(color["ink-900"]);
  const glow = new Glow(gl.extensions.has("EXT_color_buffer_float"));
  const camera = new PerspectiveCamera(28);
  earth.set(1, 0, 0, 1);
  earth.hush(0.5);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0, last = 0, elapsed = 0, added = 0;
  let w = 0, h = 0, visible = true;
  let home: At | null = null;
  function screen(p: At) {
    const v = onEarth(p.lng, p.lat).project(camera);
    return { x: (1 + v.x) * w / 2, y: (1 - v.y) * h / 2 };
  }
  function light(p: At, size: number) {
    const { x, y } = screen(p);
    const halo = ctx.createRadialGradient(x, y, 0, x, y, size * 6);
    halo.addColorStop(0, "#ffb547ee");
    halo.addColorStop(1, "#ff922000");
    ctx.fillStyle = halo;
    ctx.fillRect(x - size * 6, y - size * 6, size * 12, size * 12);
    ctx.fillStyle = color.sodium;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, 2 * Math.PI);
    ctx.fill();
  }
  function draw() {
    if (!w || !h) return;
    const phone = w < 840;
    const { pose, phase } = orbitFrame(elapsed, phone, calm.matches);
    const { pitch, yaw } = pose;
    const d = pose.distance / 1000, x = pose.x / 1000, z = pose.z / 1000;
    camera.position.set(x + d * Math.cos(pitch) * Math.sin(yaw), d * Math.sin(pitch), z + d * Math.cos(pitch) * Math.cos(yaw));
    camera.lookAt(x, 0, z);
    camera.near = d * 0.15;
    camera.far = d * 6;
    camera.setViewOffset(w, h, phone ? 0 : -0.224 * w, phone ? h * 0.31 : 0, w, h);
    camera.updateMatrixWorld();
    gl.clear();
    gl.render(earth.scene, camera);
    glow.render(gl, 0, () => {
      camera.layers.set(GLOW);
      earth.glow(true);
      gl.render(earth.scene, camera);
      earth.glow(false);
      camera.layers.set(0);
    });
    ctx.clearRect(0, 0, w, h);
    const a = screen(towns[2]!), b = screen(towns[3]!);
    if (phase < 4) {
      ctx.strokeStyle = color.sodium;
      ctx.globalAlpha = Math.min(1, phase, 4 - phase);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(a.x + (b.y - a.y) * 0.82, a.y, b.x, b.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (const town of towns) light(town, phone ? 1.65 : 2.2);
    if (home) {
      ctx.globalAlpha = calm.matches ? 1 : Math.min(1, (elapsed - added) * 1.8);
      light(home, 4);
      ctx.globalAlpha = 1;
    }
    canvas.dataset.ready = "";
  }
  function animate(now: number) {
    if (now - last >= 60) {
      elapsed += Math.min(0.1, (now - last) / 1000);
      last = now;
      draw();
    }
    frame = requestAnimationFrame(animate);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    if (!visible || document.hidden) return;
    draw();
    if (!calm.matches) frame = requestAnimationFrame(animate);
  }
  const resize = new ResizeObserver(() => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const ratio = Math.min(2, devicePixelRatio);
    gl.setPixelRatio(ratio);
    gl.setSize(w, h, false);
    overlay.width = w * ratio;
    overlay.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    refresh();
  });
  const watch = new IntersectionObserver(([entry]) => { visible = !!entry?.isIntersecting; refresh(); });
  resize.observe(canvas);
  watch.observe(canvas);
  calm.addEventListener("change", refresh);
  document.addEventListener("visibilitychange", refresh);
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    watch.disconnect();
    calm.removeEventListener("change", refresh);
    document.removeEventListener("visibilitychange", refresh);
    earth.dispose();
    glow.dispose();
    gl.dispose();
  });
  return (place: At | null) => { home = place; added = elapsed; refresh(); };
}
