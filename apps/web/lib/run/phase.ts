import { openProposal, type RunState } from "@reachable/run";

/** What the panel beside the map is for right now. */
export type Phase = "brief" | "call" | "gate" | "leaving" | "ledger" | "stopped";

export function phase(state: RunState): Phase {
  if (openProposal(state)) return "gate";
  if (state.summary) return "ledger";
  const answered = state.proposals.at(-1);
  if (state.ended && answered?.accepted === false) return "stopped";
  if (state.calls.length === 0) return "brief";
  // The buyer said yes and the first call further out hasn't started: watch the map, there is nothing to read.
  if (answered?.accepted && !state.ended && !state.calls.some((c) => c.started_at > answered.at)) return "leaving";
  return "call";
}
