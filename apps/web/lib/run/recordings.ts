/** The recorded runs in `fixtures/runs`, read while building. Server only. */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseJsonl, reduceAll, type HasItem, type RunEvent, type RunState, type Shop } from "@reachable/run";
import { markSeed } from "@/scene/model.ts";
import { isSynthetic } from "./flags.ts";
import { outcome, type Outcome } from "./outcome.ts";
import type { Cues } from "./voices.ts";

const DIR = join(process.cwd(), "../../fixtures/runs");
const VOICES = join(process.cwd(), "public/voices");

export interface RecordingInfo {
  id: string;
  item: string;
  item_en?: string | undefined;
  /** Set for test calls with a synthetic shopkeeper, which are told apart by how they went. */
  test: Outcome | null;
  /** How a whole search went: who had it, or where the buyer didn't want to look. */
  search: { found: Shop; price: number | null } | { declined: string } | null;
  /** From the plan to the answer, so the workspace can play it. */
  whole: boolean;
  /** It can be heard: `public/voices/<id>` has its calls. */
  voiced: boolean;
  /** The shop to show beside it. */
  mark: { seed: string; look: HasItem } | null;
}

export async function recordingIds(): Promise<string[]> {
  return (await readdir(DIR)).filter((f) => f.endsWith(".jsonl")).map((f) => f.slice(0, -6)).sort();
}

export async function recording(id: string): Promise<RunEvent[]> {
  return parseJsonl(await readFile(join(DIR, `${id}.jsonl`), "utf8"));
}

/** When each turn is heard. Null for a run without voices. */
export async function cues(id: string): Promise<Cues | null> {
  try {
    return JSON.parse(await readFile(join(VOICES, id, "cues.json"), "utf8")) as Cues;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function recordingList(): Promise<RecordingInfo[]> {
  const all = await Promise.all((await recordingIds()).map(async (id) => {
    const state = reduceAll(await recording(id));
    const { brief } = state;
    if (!brief) return [];
    // A whole search through the demo town is a search, whoever answered. Test calls are single ones, without a summary.
    const test = isSynthetic(state.started) && !state.summary ? outcome(state) : null;
    // The shop that has it, else the last one called.
    const picked = state.summary?.picks[0];
    const lead = state.leads.find((l) => l.lead_id === (picked?.lead_id ?? state.calls.at(-1)?.lead_id));
    const look = lead && state.verdicts[lead.lead_id]?.has_item;
    return [{
      id, item: brief.item, item_en: brief.item_en, test,
      search: test ? null : searchOutcome(state),
      whole: state.summary !== null,
      voiced: (await cues(id)) !== null,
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
