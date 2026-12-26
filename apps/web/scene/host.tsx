/** React Three Fiber around a `Town`: one render loop for every map on the page, and it owns the renderer. */
import { createRoot, useFrame } from "@react-three/fiber";
import { useEffect } from "react";
import { Town, type TownOptions } from "./town.ts";

function Stage({ town }: { town: Town }) {
  // A priority above 0 hands the drawing over: the town draws in passes, and only when something moves.
  useFrame(() => town.tick(performance.now()), 1);
  useEffect(() => town.wake(), [town]);
  return <primitive object={town.scene} />;
}

export { Roads } from "./route.ts";

export interface Hosted {
  town: Town;
  resize(w: number, h: number, inset?: { right: number; bottom: number }, on?: boolean): void;
  close(): void;
}

/** `createRoot` and not `<Canvas>`, which would bring in all of three.js whether it is used or not. */
export async function host(canvas: HTMLCanvasElement, w: number, h: number, options: TownOptions): Promise<Hosted> {
  const root = createRoot(canvas);
  const full = Math.min(window.devicePixelRatio, 2);
  let scale = 1;
  await root.configure({
    // Not the fast chip: on a laptop with two, waking it holds the page up for 0.7 s (25 Dec 2026).
    gl: { antialias: true, alpha: false, powerPreference: "low-power" },
    flat: true, frameloop: "demand", dpr: full, size: { width: w, height: h, top: 0, left: 0 },
  });
  const store = root.render(null);
  const { gl } = store.getState();
  // Asking a shader for its errors waits until it has been built, on the thread the visitor is typing on.
  gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
  const sharpen = (by: number) => {
    const next = Math.min(1, Math.max(0.64, scale * by));
    if (next === scale) return;
    scale = next;
    store.getState().setDpr(full * scale);
    canvas.dataset.scale = scale.toFixed(2);
  };
  const town = new Town(gl, () => store.getState().invalidate(), !options.hero ? options : {
    ...options,
    onSlow: () => sharpen(0.8),
    onArrive() {
      // The flight is the hard part. What comes after it is looked at for longer.
      sharpen(1.25);
      options.onArrive?.();
    },
  });
  town.resize(w, h);
  root.render(<Stage town={town} />);
  return {
    town,
    resize(width, height, inset, on) {
      if (width === 0 || height === 0) return;
      store.getState().setSize(width, height);
      town.resize(width, height, inset, on);
    },
    close() {
      town.dispose();
      root.unmount();
    },
  };
}
