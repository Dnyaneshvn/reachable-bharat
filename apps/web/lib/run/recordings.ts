/** The recorded runs in `fixtures/runs`, read while building. Server only. */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseJsonl, reduceAll, type HasItem, type RunEvent, type RunState, type Shop } from "@reachable/run";
import { markSeed } from "@/scene/model.ts";
import { isSynthetic } from "./flags.ts";
import { outcome, type Outcome } from "./outcome.ts";

const DIR = join(process.cwd(), "../../fixtures/runs");

export interface RecordingInfo {
  id: string;
  item: string;
  item_en?: string | undefined;
  /** Set for test calls with a synthetic shopkeeper, which are told apart by how they went. */
  test: Outcome | null;
  /** How a whole search went: who had it, or where the buyer didn't want to look. */
  search: { found: Shop; price: number | null } | { declined: string } | null;
  /** The shop to show beside it. */
  mark: { seed: string; look: HasItem } | null;
}

export async function recordingIds(): Promise<string[]> {
  return (await readdir(DIR)).filter((f) => f.endsWith(".jsonl")).map((f) => f.slice(0, -6)).sort();
}

export async function recording(id: string): Promise<RunEvent[]> {
  return parseJsonl(await readFile(join(DIR, `${id}.jsonl`), "utf8"));
}

export async function recordingList(): Promise<RecordingInfo[]> {
  const all = await Promise.all((await recordingIds()).map(async (id) => {
    const state = reduceAll(await recording(id));
    const { brief } = state;
    if (!brief) return [];
    const test = isSynthetic(state.started) ? outcome(state) : null;
    // The shop that has it, else the last one called.
    const picked = state.summary?.picks[0];
    const lead = state.leads.find((l) => l.lead_id === (picked?.lead_id ?? state.calls.at(-1)?.lead_id));
    const look = lead && state.verdicts[lead.lead_id]?.has_item;
    return [{
      id, item: brief.item, item_en: brief.item_en, test,
      search: test ? null : searchOutcome(state),
      mark: lead && look ? { seed: markSeed(lead.run, lead.shop.id), look } : null,
    }];
  }));
  return all.flat();
}

function searchOutcome(state: RunState): RecordingInfo["search"] {
  const pick = state.summary?.picks[0];
  const shop = state.leads.find((l) => l.lead_id === pick?.lead_id)?.shop;
  if (shop) return { found: shop, price: pick?.price_inr ?? null };
  const refused = state.proposals.findLast((p) => p.accepted === false);
  return refused?.to_area ? { declined: refused.to_area.name } : null;
}
