import type { Metadata } from "next";
import { translator } from "@/lib/i18n/index.ts";
import { outcomeTitle } from "@/lib/run/outcome.ts";
import { cues, recording, recordingIds, recordingList } from "@/lib/run/recordings.ts";
import { listed } from "@/lib/run/listed.ts";
import { ReplayView } from "@/views/ReplayView.tsx";

/** Every file in `fixtures/runs` becomes a page at build time. Anything else is a 404. */
export const dynamicParams = false;
export const generateStaticParams = async () => (await recordingIds()).map((id) => ({ id }));

interface Props { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const run = (await recordingList()).find((r) => r.id === id);
  const what = run?.test ? `Test call: ${outcomeTitle(run.test, translator("en"))}` : run?.item_en ?? run?.item ?? id;
  return { title: `${what} · Reachable` };
}

export default async function ReplayPage({ params }: Props) {
  const { id } = await params;
  const [events, voices, all] = await Promise.all([recording(id), cues(id), recordingList()]);
  return <ReplayView recorded={events} cues={voices} others={listed(all).filter((r) => r.id !== id)} />;
}
