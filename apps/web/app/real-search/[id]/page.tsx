import type { Metadata } from "next";
import { RealSearchView } from "@/views/RealSearchView.tsx";

// A buyer's own page, reached only by its link: nothing for a search engine.
export const metadata: Metadata = { title: "Your search · Reachable", robots: { index: false, follow: false } };

interface Props { params: Promise<{ id: string }> }

export default async function RealSearchPage({ params }: Props) {
  const { id } = await params;
  return <RealSearchView key={id} id={id} />;
}
