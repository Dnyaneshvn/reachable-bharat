/** The recorded runs in `fixtures/runs`, read while building. Server only. */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseJsonl, type RunEvent } from "@reachable/run";

const DIR = join(process.cwd(), "../../fixtures/runs");

export interface RecordingInfo {
  id: string;
  item: string;
  item_en?: string | undefined;
}

export async function recordingIds(): Promise<string[]> {
  return (await readdir(DIR)).filter((f) => f.endsWith(".jsonl")).map((f) => f.slice(0, -6)).sort();
}

export async function recording(id: string): Promise<RunEvent[]> {
  return parseJsonl(await readFile(join(DIR, `${id}.jsonl`), "utf8"));
}

export async function recordingList(): Promise<RecordingInfo[]> {
  const all = await Promise.all((await recordingIds()).map(async (id) => {
    const brief = (await recording(id)).find((e) => e.type === "brief.set");
    return brief ? [{ id, item: brief.item, item_en: brief.item_en }] : [];
  }));
  return all.flat();
}
