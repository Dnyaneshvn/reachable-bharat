import type { Metadata } from "next";
import { Lab } from "@/lab/Lab.tsx";
import { recording } from "@/lib/run/recordings.ts";

export const metadata: Metadata = { title: "Lab · Reachable", robots: { index: false } };
export const dynamic = "force-static";

export default async function LabPage() {
  const [found, widen] = await Promise.all([recording("phaltan-net-found"), recording("phaltan-widen")]);
  return <Lab found={found} widen={widen} />;
}
