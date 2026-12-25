import type { RunState } from "@reachable/run";
import { rupees, shopName, type Translate } from "@/lib/i18n/index.ts";

/** How a single call went, in as much detail as a title needs. */
export type Outcome =
  | { kind: "yes"; price: number | null }
  | { kind: "no"; referred: { name: string; name_local?: string } | null }
  | { kind: "unanswered" | "unknown" };

export function outcome(state: RunState): Outcome {
  const call = state.calls.at(-1);
  const verdict = call && state.verdicts[call.lead_id];
  if (verdict?.has_item === "yes") return { kind: "yes", price: verdict.price_inr ?? null };
  if (verdict?.has_item === "no") {
    const to = state.leads.find((l) => l.referred_by === call?.lead_id);
    return { kind: "no", referred: to ? { name: to.shop.name, ...(to.shop.name_local && { name_local: to.shop.name_local }) } : null };
  }
  return { kind: call?.ended?.reached ? "unknown" : "unanswered" };
}

export function outcomeTitle(o: Outcome, t: Translate): string {
  if (o.kind === "yes") return o.price === null ? t("outcome.yes") : t("outcome.price", { price: rupees(o.price) });
  if (o.kind === "no") return o.referred ? t("outcome.referred", { shop: shopName(o.referred, t.lang) }) : t("outcome.no");
  return t(`outcome.${o.kind}`);
}
