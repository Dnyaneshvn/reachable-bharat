import type { Metadata } from "next";
import { messages } from "@/lib/i18n/index.ts";
import preview from "./opengraph-image.png";
import { WaitlistView } from "@/views/WaitlistView.tsx";

const title = "Reachable · Join the waitlist";
const description = messages.en["wait.intro"];
const images = [{
  url: preview.src, width: preview.width, height: preview.height,
  alt: `${messages.en["wait.head"]} ${messages.en["access.ask"]}.`,
}];
export const metadata: Metadata = {
  title, description, robots: { index: true, follow: true },
  openGraph: { title, description, type: "website", url: "/waitlist", images },
  twitter: { card: "summary_large_image", title, description, images },
};

export default function WaitlistPage() {
  return <WaitlistView />;
}
