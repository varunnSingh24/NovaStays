"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { mix, useChapterMotion } from "../core/use-motion";
import { theme } from "@/styles/theme.generated";

/**
 * Entrances for a property page section. Children opt in with data-reveal:
 *   "wipe"  the photo is uncovered left to right (clip-path)
 *   "mask"  a frame opens upward while the photo settles from 1.15× scale
 *   "rise"  text lifts and fades in
 * Varied on purpose so a long page never repeats one move. Static tier: none.
 */
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  useChapterMotion(root, ({ gsap }) => {
    const at = (el: Element) => ({ trigger: el, start: "top 85%", once: true });
    gsap.utils.toArray<HTMLElement>("[data-reveal=wipe]").forEach((el) =>
      gsap.fromTo(el, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 1.6, ease: "expo.inOut", clearProps: "clipPath", scrollTrigger: at(el) }),
    );
    gsap.utils.toArray<HTMLElement>("[data-reveal=mask]").forEach((el) => {
      gsap.fromTo(el, { clipPath: "inset(100% 0 0 0)" }, { clipPath: "inset(0% 0 0 0)", duration: 1.4, ease: "expo.out", clearProps: "clipPath", scrollTrigger: at(el) });
      const img = el.querySelector("img");
      if (img) gsap.fromTo(img, { scale: 1.15 }, { scale: 1, duration: 2, ease: "expo.out", scrollTrigger: at(el) });
    });
    gsap.utils.toArray<HTMLElement>("[data-reveal=rise]").forEach((el) =>
      gsap.from(el, { y: 40, autoAlpha: 0, duration: 1.2, ease: "expo.out", scrollTrigger: at(el) }),
    );
  });
  return (
    <div ref={root} className={className}>
      {children}
    </div>
  );
}

/** Tint the page (the colour on <html>) toward this residence's photo, 10% into ink. Restored on leave. */
export function PageTint({ colour }: { colour: string | null }) {
  useEffect(() => {
    if (!colour || !/^#[0-9a-f]{6}$/i.test(colour)) return;
    const html = document.documentElement;
    html.style.setProperty("--section-tint", mix(theme.colours.base, colour, 0.05));
    return () => html.style.setProperty("--section-tint", "var(--uns-base)");
  }, [colour]);
  return null;
}
