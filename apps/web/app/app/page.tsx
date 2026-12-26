import type { Metadata } from "next";
import { recordingList } from "@/lib/run/recordings.ts";
import { AppView } from "@/views/AppView.tsx";

export const metadata: Metadata = {
  title: "Find something · Reachable",
  description: "Say what you need. Reachable phones the shops one by one and asks.",
};
export const dynamic = "force-static";

export default async function AppPage() {
  return <AppView recordings={(await recordingList()).filter((r) => r.whole)} />;
}
