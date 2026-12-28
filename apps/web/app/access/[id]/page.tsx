import type { Metadata } from "next";
import { AccessView } from "@/views/AccessView.tsx";

// A buyer's own page, reached only by its link: nothing for a search engine.
export const metadata: Metadata = { title: "Real calls · Reachable", robots: { index: false, follow: false } };

interface Props { params: Promise<{ id: string }> }

export default async function AccessPage({ params }: Props) {
  const { id } = await params;
  return <AccessView key={id} id={id} />;
}
