import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseJsonl } from "@reachable/run";
import type { Metadata } from "next";
import { Lab } from "@/lab/Lab.tsx";

export const metadata: Metadata = { title: "Lab · Reachable", robots: { index: false } };
export const dynamic = "force-static";

/** Read while building, so the page ships with its recordings and needs no server. */
const recording = async (name: string) =>
  parseJsonl(await readFile(join(process.cwd(), "../../fixtures/runs", `${name}.jsonl`), "utf8"));

export default async function LabPage() {
  const [found, widen] = await Promise.all([recording("phaltan-net-found"), recording("phaltan-widen")]);
  return <Lab found={found} widen={widen} />;
}
