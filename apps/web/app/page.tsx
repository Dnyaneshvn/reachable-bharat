import { testLines } from "@/lib/run/lines.ts";
import { cues, recording } from "@/lib/run/recordings.ts";
import { LandingPage } from "@/views/LandingPage.tsx";

export const dynamic = "force-static";

export default async function Home() {
  const [near, budget, lines, bulb, drill] = await Promise.all([recording("pune-near"), recording("pune-budget"), testLines(), cues("pune-near"), cues("pune-budget")]);
  return <LandingPage {...{ near, budget, lines }} cues={{ near: bulb, budget: drill }} />;
}
