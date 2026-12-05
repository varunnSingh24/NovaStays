import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { TIER_BOOT_SCRIPT } from "@/experience/core/boot-script";
import { TAGLINE } from "@/lib/brand";
import { isTestSite } from "@/lib/site-mode";
import { displaySerif, uiSans } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: `Urban Nova Stays — ${TAGLINE}`, template: "%s — Urban Nova Stays" },
  description: "A private collection of eleven residences, booked directly.",
  openGraph: { type: "website", siteName: "Urban Nova Stays", locale: "en_IN" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#0e0d0b",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The boot script sets data-tier / data-preloading before first paint, so React
    // must not treat those attributes as a hydration mismatch.
    <html lang="en-IN" className={`${displaySerif.variable} ${uiSans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: TIER_BOOT_SCRIPT }} />
      </head>
      <body>
        {isTestSite() ? (
          <p role="note" className="label pointer-events-none fixed top-1/2 right-0 z-[200] origin-bottom-right -translate-y-1/2 -rotate-90 bg-brass/90 px-3 py-1 text-[0.5625rem] tracking-[0.2em] text-ink">
            Test site<span className="hidden sm:inline"> · test payments · no real bookings</span>
          </p>
        ) : null}
        {children}
        <div aria-hidden className="grain" />
      </body>
    </html>
  );
}
