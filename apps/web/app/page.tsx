import { recording } from "@/lib/run/recordings.ts";
import { LandingPage } from "@/views/LandingPage.tsx";

export const dynamic = "force-static";

export default async function Home() {
  return <LandingPage events={await recording("phaltan-net-found")} />;
}
