import { testLines } from "@/lib/run/lines.ts";
import { cues, recording, recordingList } from "@/lib/run/recordings.ts";
import { LandingPage } from "@/views/LandingPage.tsx";

export const dynamic = "force-static";

export default async function Home() {
  const [found, widen, lines, recordings, net, walker] = await Promise.all([recording("phaltan-net-found"), recording("phaltan-widen"), testLines(), recordingList(), cues("phaltan-net-found"), cues("phaltan-widen")]);
  return <LandingPage {...{ found, widen, lines, recordings }} cues={{ found: net, widen: walker }} />;
}
