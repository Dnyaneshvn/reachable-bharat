/** The limits a buyer can put on a search, as they stand in the sentence under the question. Pure. */
export const WHEN = ["any", "today", "tomorrow", "week"] as const;
export const KM = [1, 2, 5, 10] as const;
export const MAX_REAL_BUDGET = 10_000_000;
export const MAX_DEMO_BUDGET = 1_000_000;

export interface Limits {
  /** The most the buyer would pay, in rupees. Null: any price. */
  price: number | null;
  by: (typeof WHEN)[number];
  km: number;
}

export const NO_LIMITS: Limits = { price: null, by: "any", km: 5 };

/** "₹1,500", "1500/-" or "१५००". Null when there is no amount in it, which means any price. */
export function amount(text: string): number | null {
  const digits = text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966)).replace(/[,\s]/g, "").match(/\d+/)?.[0];
  const n = Number(digits ?? 0);
  return n > 0 ? n : null;
}
