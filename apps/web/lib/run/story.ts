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

/**
 * One search followed from the first call to the answer: a drill, where the first shop names another, that one is over
 * the limit, and the search asks before going on to Katraj.
 */
export function storySteps(run: readonly RunEvent[]): Step[] {
  const calls = (e: RunEvent) => e.type === "call.started";
  const yes = (e: RunEvent) => e.type === "verdict.set" && e.has_item === "yes";
  const first = after(run, "call", calls) - 1;
  // Until the agent has said who it is.
  const hello = after(run, "first sentence", (e) => e.type === "call.turn" && e.final && e.speaker === "agent");
  // The name passed on is on the list, before that call has ended.
  const named = after(run, "referral", (e) => e.type === "referral.captured");
  const listed = named + after(run.slice(named), "shop that was named", (e) => e.type === "lead.added");
  const asked = after(run, "proposal", (e) => e.type === "proposal.raised");
  if (after(run, "shop that has it", yes) > asked) throw new Error("This recording asks before any shop has it");
  return [
    { name: "near", events: run, from: first, to: hello },
    { name: "refer", events: run, from: hello, to: listed },
    { name: "ask", events: run, from: listed, to: asked },
    { name: "ledger", events: run, from: asked + 1, to: after(run, "summary", (e) => e.type === "summary.ready") },
  ];
}

/** Events shown when `part` (0 to 1) of a step has been scrolled through. */
export const eventsAt = (step: Step, part: number) =>
  Math.round(step.from + (step.to - step.from) * Math.min(1, Math.max(0, part)));
