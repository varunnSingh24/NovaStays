import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { displaySerif, uiSans } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "Urban Nova Stays", template: "%s — Urban Nova Stays" },
  description: "A private collection of eleven residences, booked directly.",
};

export const viewport: Viewport = {
  themeColor: "#0e0d0b",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={`${displaySerif.variable} ${uiSans.variable}`}>
      <body>
        {children}
        <div aria-hidden className="grain" />
      </body>
    </html>
  );
}
