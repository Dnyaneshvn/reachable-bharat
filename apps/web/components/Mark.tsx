import type { HasItem } from "@reachable/run";
import type { CSSProperties } from "react";
import { DASH, mark } from "@/lib/mark/index.ts";
import css from "./Mark.module.css";

export type MarkLook = HasItem | "live" | "empty";

/** A shop's mark. `draw` plays the strokes in, inner ring first. Decorative: the shop's name is always next to it. */
export function Mark({ seed, look, draw = false, className }: { seed: string; look: MarkLook; draw?: boolean; className?: string }) {
  const { strokes } = mark(seed);
  return (
    <svg viewBox="-1.06 -1.06 2.12 2.12" className={[css.mark, css[look], className].filter(Boolean).join(" ")} aria-hidden="true">
      {look === "empty" ? (
        <rect x="-0.16" y="-0.16" width="0.32" height="0.32" />
      ) : (
        strokes.map((s, i) => (
          <path
            // Remounting on a new look replays the drawing.
            key={`${look}-${i}`}
            d={look === "unknown" ? s.half : s.d}
            pathLength={draw && look !== "unknown" ? 1 : undefined}
            className={draw ? css.drawn : undefined}
            strokeDasharray={look === "unknown" && s.period ? `${s.period * DASH} ${s.period * (1 - DASH)}` : undefined}
            style={{ "--i": i / strokes.length } as CSSProperties}
          />
        ))
      )}
      {/* The half nobody got to draw, barely there: the same shop, unfinished. */}
      {look === "unknown" && <path className={css.ghost} d={strokes.map((s) => s.rest).join("")} />}
    </svg>
  );
}
