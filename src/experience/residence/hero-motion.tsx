"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";
import { useChapterMotion } from "../core/use-motion";

/**
 * The residence page's opening screen, in motion. Markup stays server-rendered
 * (children); this only adds the choreography, and nothing in the static tier.
 *   arriving   the number and type slide in, the name rises from behind its
 *              mask, the facts and "All photos" follow. It waits a beat so a
 *              photo morphing in from the Collection lands first.
 *   leaving    as the page scrolls, the photo drifts down and zooms a little
 *              and the words lift away (scrubbed).
 * Text moves and fades with transform and opacity only, so it's always in the
 * accessibility tree.
 */
export function HeroMotion({ children, className, style, labelledBy }: { children: ReactNode; className?: string; style?: CSSProperties; labelledBy: string }) {
  const root = useRef<HTMLElement>(null);

  useChapterMotion(root, ({ gsap, tier }) => {
    const tl = gsap.timeline({ delay: 0.35, defaults: { ease: "expo.out" } });
    tl.from("[data-hero-kicker] > *", { opacity: 0, x: -14, duration: 1, stagger: 0.08 }, 0)
      .from("[data-hero-rule]", { scaleX: 0, transformOrigin: "0 50%", duration: 1.1, ease: "expo.inOut" }, 0.05)
      .from("[data-hero-name]", { yPercent: 105, duration: 1.4 }, 0.1)
      .from("[data-hero-line]", { scaleX: 0, transformOrigin: "0 50%", duration: 1.4, ease: "expo.inOut" }, 0.35)
      .from("[data-hero-facts] > *", { opacity: 0, y: 14, duration: 0.9, stagger: 0.06 }, 0.55)
      .from("[data-hero-more]", { opacity: 0, duration: 0.9 }, 0.8);

    const leave = { trigger: root.current, start: "top top", end: "bottom top", scrub: tier === "full" ? 0.6 : true };
    gsap.fromTo("[data-hero-photo]", { yPercent: 0, scale: 1 }, { yPercent: tier === "full" ? 14 : 8, scale: 1.08, ease: "none", scrollTrigger: leave });
    gsap.to("[data-hero-words]", { yPercent: -30, opacity: 0, ease: "none", scrollTrigger: { ...leave, end: "bottom 30%" } });
  });

  return (
    <section ref={root} aria-labelledby={labelledBy} className={className} style={style}>
      {children}
    </section>
  );
}
