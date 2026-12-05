import type { ReactNode } from "react";
import { getSiteInfo } from "@/features/site/data";
import { ExperienceProvider } from "@/experience/core/experience";
import { LazyCursor } from "@/experience/cursor/lazy-cursor";
import { LazyBookingDock } from "@/experience/dock/lazy-dock";
import { SiteHeader } from "@/experience/chapters/site-header";
import { Curtain } from "@/experience/transitions/curtain";
import { MorphOverlay } from "@/experience/transitions/morph";
import { WebGLHost } from "@/experience/canvas/host";

/** The public site: smooth scroll, cursor, header, booking dock, page curtain, one shared WebGL canvas. */
export default async function SiteLayout({ children }: { children: ReactNode }) {
  const { maxGuests } = await getSiteInfo();
  return (
    <ExperienceProvider>
      <WebGLHost />
      <SiteHeader />
      {children}
      <LazyBookingDock maxGuests={maxGuests} />
      <Curtain />
      <MorphOverlay />
      <LazyCursor />
    </ExperienceProvider>
  );
}
