/**
 * Two optional fields the backend is adding to the contract (prompts/frontend-02b.md, 6 and 8). Read here so the
 * pages are ready for them; once `@reachable/run` has them, the extra types can go.
 */
import type { Place, RunStarted } from "@reachable/run";

/**
 * The shopkeeper in this run is a synthetic voice. Recorded test calls are named `live-*`; until they carry the flag,
 * the name counts, because the label must never be missing. An explicit `false` wins.
 */
export const isSynthetic = (started: (RunStarted & { synthetic_shopkeeper?: boolean }) | null | undefined) =>
  started?.synthetic_shopkeeper ?? started?.run.startsWith("live-") ?? false;

/** Only roughly known, e.g. from "near the ST stand". */
export const isApprox = (place: Place & { approx?: boolean }) => place.approx === true;
