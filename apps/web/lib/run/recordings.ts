/** The recorded runs in `fixtures/runs`, read while building. Server only. */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseJsonl, reduceAll, type RunEvent } from "@reachable/run";
import { isSynthetic } from "./flags.ts";
import { outcome, type Outcome } from "./outcome.ts";

const DIR = join(process.cwd(), "../../fixtures/runs");

export interface RecordingInfo {
  id: string;
  item: string;
  item_en?: string | undefined;
  /** Set for test calls with a synthetic shopkeeper, which are told apart by how they went. */
  test: Outcome | null;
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
    return brief ? [{ id, item: brief.item, item_en: brief.item_en, test: isSynthetic(state.started) ? outcome(state) : null }] : [];
  }));
  return all.flat();
}
