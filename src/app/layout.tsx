import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { TIER_BOOT_SCRIPT } from "@/experience/core/boot-script";
import { isTestSite } from "@/lib/site-mode";
import { displaySerif, uiSans } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "Urban Nova Stays", template: "%s — Urban Nova Stays" },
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
          <p role="note" className="label fixed right-0 bottom-0 left-0 z-[200] bg-brass px-4 py-1.5 text-center text-[0.625rem] text-ink">
            Test site · payments are in test mode · no real bookings
          </p>
        ) : null}
        {children}
        <div aria-hidden className="grain" />
      </body>
    </html>
  );
}
