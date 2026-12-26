import type { CSSProperties } from "react";
import css from "./Logo.module.css";

/** One petal, from the ring to the edge, in a circle of radius 1. */
const PETAL = "M0-.13C-.56-.48-.35-.87 0-1C.35-.87 .56-.48 0-.13Z";
const PETALS = Array.from({ length: 8 }, (_, i) => i * 45);

/**
 * Reachable's own mark and name: eight open petals round a ring and a point. Always the same and always in the colour of
 * the text, so it isn't taken for a shop's mark, whose shape comes from the shop and whose colour is its answer.
 * It is as large as the type around it. `app/icon.svg` is the same figure, on a dark tile, for a browser tab.
 */
export function Logo({ name }: { name: string }) {
  return (
    <span className={css.logo} data-logo="">
      <svg viewBox="-1.04 -1.04 2.08 2.08" aria-hidden="true">
        {PETALS.map((turn, i) => <g key={turn} transform={`rotate(${turn})`}><path d={PETAL} pathLength={1} style={{ "--i": i } as CSSProperties} /></g>)}
        <circle r=".175" />
        <circle r=".05" className={css.point} />
      </svg>
      <span>{name}</span>
    </span>
  );
}
