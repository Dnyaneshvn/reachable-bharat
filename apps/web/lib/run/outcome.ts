import type { HasItem, LeadView, RunState, VerdictSet } from "@reachable/run";
import { rupees, shopName, type Translate } from "@/lib/i18n/index.ts";

/** It has the item, for more than the buyer wants to pay: worth telling, but not what they are looking for. */
export const overLimit = (state: RunState, lead: Pick<LeadView, "lead_id">): boolean => {
  const [verdict, most] = [state.verdicts[lead.lead_id], state.brief?.budget_inr];
  return verdict?.has_item === "yes" && verdict.price_inr !== undefined && most !== undefined && verdict.price_inr > most;
};

/** It has it, within the limit if there is one: the only kind of "found" there is. */
export const withinLimit = (state: RunState, lead: Pick<LeadView, "lead_id">): boolean =>
  state.verdicts[lead.lead_id]?.has_item === "yes" && !overLimit(state, lead);

/** How the search ended, as it can be told: "found" only with a shop within the limit. */
export function endOf(state: RunState): "found" | "none" | "stopped" | null {
  const reason = state.ended?.reason;
  if (!reason) return null;
  if (reason === "stopped" || reason === "declined") return "stopped";
  if (reason === "exhausted") return "none";
  return Object.keys(state.verdicts).some((id) => withinLimit(state, { lead_id: id })) ? "found" : "none";
}

export type AnswerWord = HasItem | "over" | "unsaid";
/** The word for what a shop said (`verdict.*`). A shop that picked up and never said is not one we never reached. */
export function answerOf(state: RunState, lead: Pick<LeadView, "lead_id">): AnswerWord {
  if (overLimit(state, lead)) return "over";
  const said = state.verdicts[lead.lead_id]?.has_item ?? "unknown";
  return said === "unknown" && state.calls.some((c) => c.lead_id === lead.lead_id && c.ended?.reached) ? "unsaid" : said;
}
/** They have it, and no price was confirmed. The page says so: a blank would look like an oversight. */
export const unpriced = (verdict: Pick<VerdictSet, "has_item" | "price_inr"> | null | undefined) => verdict?.has_item === "yes" && verdict.price_inr === undefined;

/** The shops to go to, best first as the summary has them. One over the limit is only among them if there is nothing else. */
export function toGoTo(state: RunState, called: readonly LeadView[]): LeadView[] {
  const picked = (state.summary?.picks ?? []).flatMap((p) => called.filter((l) => l.lead_id === p.lead_id));
  const within = picked.filter((l) => !overLimit(state, l));
  return within.length > 0 ? within : picked;
}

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
