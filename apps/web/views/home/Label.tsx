import type { ReactNode } from "react";
import type from "./type.module.css";

/** `01 · The problem`, over a section's headline. */
export function Label({ n, children }: { n: number; children: ReactNode }) {
  return <p data-label={n} className={type.label}><span>{String(n).padStart(2, "0")} · </span>{children}</p>;
}
