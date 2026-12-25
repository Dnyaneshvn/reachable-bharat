import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseJsonl, type RunEvent } from "../src";

const dir = fileURLToPath(new URL("../../../fixtures/runs/", import.meta.url));

export const fixtures: [name: string, events: RunEvent[]][] = readdirSync(dir)
  .filter((f) => f.endsWith(".jsonl"))
  .sort()
  .map((f) => [f.replace(".jsonl", ""), parseJsonl(readFileSync(dir + f, "utf8"))]);

export function fixture(name: string): RunEvent[] {
  const found = fixtures.find(([n]) => n === name);
  if (!found) throw new Error(`No fixture ${name}`);
  return found[1];
}

type Payload<E> = E extends RunEvent ? Omit<E, "v" | "run" | "seq" | "at"> : never;

/** Numbers bare payloads into a log, one second apart. */
export function log(...payloads: Payload<RunEvent>[]): RunEvent[] {
  return payloads.map((p, i) => ({
    v: 1,
    run: "test",
    seq: i + 1,
    at: new Date(Date.UTC(2026, 11, 25, 6, 0, i)).toISOString(),
    ...p,
  })) as RunEvent[];
}

export const area = { name: "Phaltan", lat: 17.99, lng: 74.43, radius_km: 5 };
export const brief = {
  type: "brief.set" as const, item: "net", must_have: [], area, source: "text" as const,
};

export const lead = (lead_id: string, road_km?: number) => ({
  type: "lead.added" as const,
  lead_id,
  shop: { id: lead_id, name: lead_id, place: area },
  source: "map" as const,
  ...(road_km === undefined ? {} : { road_km }),
});

export const verdict = (lead_id: string, has_item: "yes" | "no" | "unknown", p_yes: number | null) => ({
  type: "verdict.set" as const, lead_id, call_id: `c-${lead_id}`, has_item, p_yes,
});

export const proposal = {
  type: "proposal.raised", proposal_id: "p1", kind: "widen_area", message: "?",
} as const;
