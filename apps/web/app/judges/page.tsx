import type { Metadata } from "next";
import { JudgeGuide } from "@/views/JudgeGuide.tsx";

export const metadata: Metadata = {
  title: "Judges’ guide · Reachable",
  description: "Follow a search from the first request to the shop’s answer, try a call, and see where all 11 Sarvam products fit.",
};

export default function JudgesPage() {
  return <JudgeGuide />;
}
