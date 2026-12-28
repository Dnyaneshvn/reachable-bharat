import type { Metadata } from "next";
import { OwnerView } from "@/views/OwnerView.tsx";

// Linked from nowhere on the site, and kept out of search engines.
export const metadata: Metadata = { title: "Owner · Reachable", robots: { index: false, follow: false, nocache: true } };

export default function OwnerPage() {
  return <OwnerView />;
}
