/** How a search ended, in one line: "Found · Dongarmatha Hardware, Katraj · ₹2,650 · 5.3 km · 1 min 53 s". Pure. */
import type { LeadView, RunState } from "@reachable/run";
import { leads } from "@reachable/run";
import { endOf, overLimit, withinLimit } from "@/lib/run/outcome.ts";
import { roadKm, rupees, shopName, townName, type Translate } from "@/lib/i18n/index.ts";
import { minutes } from "@/lib/run/record.ts";

export interface Ended {
  kind: "found" | "none" | "stopped";
  parts: string[];
  /** The shop that has it, for "Hear the call". */
  lead?: LeadView | undefined;
  /** The parts on their own, for a notification that says them in its own order. */
  price?: number | undefined;
  km?: string | null | undefined;
  time?: string | null | undefined;
  /** Shops that have it for more than the limit. */
  over?: number | undefined;
}

/** From the run's start to its end, as recorded. */
export function took(state: RunState): number | null {
  const from = state.events.find((e) => e.type === "run.started")?.at;
  const to = state.events.findLast((e) => e.type === "run.ended")?.at;
  return from && to ? Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000)) : null;
}

export function endedLine(state: RunState, t: Translate): Ended | null {
  const kind = endOf(state);
  if (!kind) return null;
  const seconds = took(state);
  const time = seconds === null ? null : minutes(seconds, { min: t("time.min"), s: t("time.s") });
  const all = leads(state);
  if (kind === "found") {
    // The agent's first pick within the limit. Without a summary, the first shop that has it within the limit.
    const pick = state.summary?.picks.find((p) => withinLimit(state, p));
    const lead = all.find((l) => l.lead_id === pick?.lead_id) ?? all.find((l) => withinLimit(state, l));
    if (lead) {
      const price = pick?.price_inr ?? lead.verdict?.price_inr;
      const km = pick?.road_km !== undefined ? roadKm({ road_km: pick.road_km, road_estimate: lead.road_estimate }, t) : roadKm(lead, t);
      // The locality, not the street: "Satara Road, Katraj" is said "Katraj".
      const where = [shopName(lead.shop, t.lang), townName(lead.shop.place.name.split(",").at(-1)!.trim(), t.lang)].filter(Boolean).join(", ");
      return { kind: "found", lead, price, km, time, parts: [t("list.found"), where, price !== undefined && rupees(price), km, time].filter((p): p is string => Boolean(p)) };
    }
  }
  const calls = t("record.calls", { n: state.calls.length });
  // Shops that have it for more than the limit don't make it found: it wasn't found for that much.
  const budget = state.brief?.budget_inr;
  const over = budget === undefined ? 0 : all.filter((l) => overLimit(state, l)).length;
  const head = kind === "stopped" ? t("list.stopped") : budget !== undefined && over > 0 ? t("list.none.within", { price: rupees(budget) }) : t("list.none");
  return { kind: kind === "stopped" ? "stopped" : "none", time, over, parts: [head, calls, time].filter((p): p is string => Boolean(p)) };
}
