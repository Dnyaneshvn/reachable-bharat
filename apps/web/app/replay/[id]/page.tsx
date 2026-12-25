import type { Metadata } from "next";
import { recording, recordingIds, recordingList } from "@/lib/run/recordings.ts";
import { ReplayView } from "@/views/ReplayView.tsx";

/** Every file in `fixtures/runs` becomes a page at build time. Anything else is a 404. */
export const dynamicParams = false;
export const generateStaticParams = async () => (await recordingIds()).map((id) => ({ id }));

interface Props { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const run = (await recordingList()).find((r) => r.id === id);
  return { title: `${run?.item_en ?? run?.item ?? id} · Reachable` };
}

export default async function ReplayPage({ params }: Props) {
  const { id } = await params;
  const [events, all] = await Promise.all([recording(id), recordingList()]);
  return <ReplayView events={events} others={all.filter((r) => r.id !== id)} />;
}
