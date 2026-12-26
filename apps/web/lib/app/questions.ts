/** What the answers before the plan make of the limits. The questions themselves are in the contract (docs/CONTRACT.md). Pure. */
import type { QuestionState } from "@reachable/run";
import { rupees, type Translate } from "@/lib/i18n/index.ts";
import { WHEN, type Limits } from "./limits.ts";

/** One part of the sentence. `from`: the question that settled it. */
export interface Part { key: string; words: string; from: string | null }

/** Answered, rather than skipped. */
const given = (all: readonly QuestionState[]) => all.flatMap((q) => (q.reply?.answer ? [{ ...q, option: q.reply.option_id, words: q.reply.answer }] : []));

/** "up-to-1500": the options for a price carry it in their id (docs/API.md). */
const upTo = (option: string | undefined) => Number(option?.match(/^up-to-(\d+)$/)?.[1] ?? 0) || null;
const day = (option: string | undefined) => WHEN.find((w) => w === option);

/** The limits as they stand after the answers, in the reader's language: "5 litre · under ₹1,000 · today · within 5 km". */
export function sentence(limits: Limits, all: readonly QuestionState[], t: Translate): Part[] {
  const done = given(all);
  const now = settle(limits, all);
  const budget = done.findLast((q) => q.about === "budget");
  const by = done.findLast((q) => q.about === "needed_by");
  const sizes = done.filter((q) => q.about === "size" && q.option !== "any").map((q) => ({ key: q.question_id, words: q.words, from: q.question_id }));
  const price = now.price === null ? t("app.price.any") : t("app.price.under", { price: rupees(now.price) });
  return [
    ...sizes,
    // Typed instead of tapped, it stays in the buyer's own words.
    { key: "price", words: budget && !budget.option ? budget.words : sizes.length > 0 ? price[0]!.toLowerCase() + price.slice(1) : price, from: budget?.question_id ?? null },
    { key: "by", words: by && !by.option ? by.words : t(`app.by.${now.by}`), from: by?.question_id ?? null },
    { key: "km", words: t("app.km", { km: limits.km }), from: null },
  ];
}

/** The limits with the tapped answers in them, for the next time the question page is opened. */
export function settle(limits: Limits, all: readonly QuestionState[]): Limits {
  let next = limits;
  for (const { about, option } of given(all)) {
    if (about === "budget" && (option === "any" || upTo(option))) next = { ...next, price: upTo(option) };
    if (about === "needed_by") next = { ...next, by: day(option) ?? next.by };
  }
  return next;
}
