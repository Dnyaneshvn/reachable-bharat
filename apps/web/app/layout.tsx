import type { Metadata, Viewport } from "next";
import { color, tokensCss } from "@/lib/tokens.ts";
import { WaitlistBackup } from "@/components/WaitlistBackup.tsx";
import "./globals.css";

const description = "Reachable phones the shops near you, in their language, and asks for what you need.";
// Vercel sets this while building. Link previews need the full address of the picture.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const metadata: Metadata = {
  metadataBase: new URL(host ? `https://${host}` : "http://localhost:3000"),
  title: "Reachable",
  description,
  openGraph: { title: "Reachable", description, siteName: "Reachable", type: "website" },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: color["ink-900"], colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <style dangerouslySetInnerHTML={{ __html: tokensCss() }} />
        <link rel="preload" href="/fonts/newsreader-latin.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/anek-latin.woff2" as="font" type="font/woff2" crossOrigin="" />
      </head>
      <body>{children}<WaitlistBackup /></body>
    </html>
  );
}
