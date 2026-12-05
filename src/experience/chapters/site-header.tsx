"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Wordmark } from "@/ui/primitives";
import { withGsap } from "../core/gsap";
import { useMotionAllowed } from "../core/experience";
import { TransitionLink } from "../transitions/curtain";

/** Wordmark and two quiet links. Hides while scrolling down, returns on the way up. */
export function SiteHeader() {
  const ref = useRef<HTMLElement>(null);
  const pathname = usePathname();
  const motion = useMotionAllowed();

  useEffect(() => {
    if (!motion || !ref.current) return;
    return withGsap(({ gsap }) => {
    let last = window.scrollY;
    let hidden = false;
    const onScroll = () => {
      const y = window.scrollY;
      const down = y > last + 4;
      const up = y < last - 4;
      if (down && y > 200 && !hidden) {
        hidden = true;
        gsap.to(ref.current, { yPercent: -110, duration: 0.6, ease: "expo.out" });
      } else if (up && hidden) {
        hidden = false;
        gsap.to(ref.current, { yPercent: 0, duration: 0.6, ease: "expo.out" });
      }
      if (down || up) last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
    });
  }, [motion, pathname]);

  return (
    <header ref={ref} className="fixed inset-x-0 top-0 z-30 mix-blend-difference">
      <div className="grid-12 items-center py-5 md:py-6">
        <TransitionLink href="/" label="Urban Nova" className="col-span-7 justify-self-start text-bone md:col-span-6">
          {/* The accessible name starts with the visible words (WCAG 2.5.3). */}
          <Wordmark size="sm" rule="current" />
          <span className="sr-only"> home</span>
        </TransitionLink>
        <nav aria-label="Main" className="col-span-5 flex justify-end gap-5 whitespace-nowrap md:col-span-6 md:gap-8">
          <a href={pathname === "/" ? "#collection" : "/#collection"} className="label hidden text-bone hover:opacity-70 sm:inline">
            Residences
          </a>
          {/* Not prefetched: the sign-in page carries the auth client, which no browsing visitor needs. */}
          <TransitionLink href="/account" prefetch={false} label="Your stays" className="label text-bone hover:opacity-70">
            Your stays
          </TransitionLink>
        </nav>
      </div>
    </header>
  );
}
