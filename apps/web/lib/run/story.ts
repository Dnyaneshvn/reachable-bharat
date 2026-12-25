/** The landing's "How a search runs": which stretch of which recording each step covers. */
import type { RunEvent } from "@reachable/run";

export const STEPS = ["near", "refer", "ask", "ledger"] as const;
export type StepName = (typeof STEPS)[number];

export interface Step {
  name: StepName;
  events: readonly RunEvent[];
  /** How many events are in at the start of the step, and at its end. */
  from: number;
  to: number;
}

const after = (events: readonly RunEvent[], what: string, test: (e: RunEvent) => boolean) => {
  const at = events.findIndex(test);
  if (at === -1) throw new Error(`This recording has no ${what}`);
  return at + 1;
};

export function storySteps(found: readonly RunEvent[], widen: readonly RunEvent[]): Step[] {
  const calls = (e: RunEvent) => e.type === "call.started";
  const referral = after(found, "referral", (e) => e.type === "referral.captured");
  const asked = after(widen, "proposal", (e) => e.type === "proposal.raised");
  return [
    { name: "near", events: found, from: after(found, "call", calls) - 1, to: referral - 1 },
    { name: "refer", events: found, from: referral - 1, to: after(found, "shop that has it", (e) => e.type === "verdict.set" && e.has_item === "yes") },
    { name: "ask", events: widen, from: after(widen, "call", calls) - 1, to: asked },
    { name: "ledger", events: widen, from: asked + 1, to: after(widen, "summary", (e) => e.type === "summary.ready") },
  ];
}

/** Events shown when `part` (0 to 1) of a step has been scrolled through. */
export const eventsAt = (step: Step, part: number) =>
  Math.round(step.from + (step.to - step.from) * Math.min(1, Math.max(0, part)));
