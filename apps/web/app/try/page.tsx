import type { Metadata } from "next";
import { TryView } from "@/views/TryView.tsx";

export const metadata: Metadata = {
  title: "You be the shopkeeper · Reachable",
  description: "Reachable calls you in your browser. Pretend you run a shop in Phaltan.",
};
export const dynamic = "force-static";

export default function TryPage() {
  return <TryView />;
}
