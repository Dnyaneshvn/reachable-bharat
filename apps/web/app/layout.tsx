import type { Metadata, Viewport } from "next";
import { color, tokensCss } from "@/lib/tokens.ts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Reachable",
  description: "Reachable phones the shops near you, in their language, and asks for what you need.",
};
export const viewport: Viewport = { themeColor: color["ink-900"], colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="mr">
      <head>
        <style dangerouslySetInnerHTML={{ __html: tokensCss() }} />
        <link rel="preload" href="/fonts/tiro-devanagari-marathi.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/anek-latin.woff2" as="font" type="font/woff2" crossOrigin="" />
      </head>
      <body>{children}</body>
    </html>
  );
}
