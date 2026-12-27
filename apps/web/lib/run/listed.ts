/**
 * The recorded searches the lists offer, in this order (owner, 27 Dec 2026). Every other recording keeps its file and
 * its replay page, which tests and links use; it is only left out of the lists.
 */
export const LISTED = [
  "pune-budget", "pune-near", "pune-referral",
  "phaltan-net-found", "phaltan-widen", "phaltan-declined",
  "demo-questions", "demo-found", "demo-ta-found", "demo-te-found", "demo-kn-found", "demo-gu-found",
] as const;

/** Those of `all` that are listed, in the order above. */
export function listed<T extends { id: string }>(all: readonly T[]): T[] {
  const at = (id: string) => (LISTED as readonly string[]).indexOf(id);
  return all.filter((r) => at(r.id) >= 0).toSorted((a, b) => at(a.id) - at(b.id));
}
