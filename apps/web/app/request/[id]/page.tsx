import type { Metadata } from "next";
import { RequestView } from "@/views/RequestView.tsx";

// A buyer's own page, reached only by its link: nothing for a search engine.
export const metadata: Metadata = { title: "Your call request · Reachable", robots: { index: false, follow: false } };

interface Props { params: Promise<{ id: string }> }

export default async function RequestPage({ params }: Props) {
  const { id } = await params;
  return <RequestView id={id} />;
}
