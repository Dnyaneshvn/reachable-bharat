import type { Metadata } from "next";
import { JoinView } from "@/views/JoinView.tsx";

export const metadata: Metadata = { title: "Invite · Reachable", robots: { index: false, follow: false, nocache: true } };

export default function JoinPage() {
  return <JoinView />;
}
