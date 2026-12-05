"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { entrances } from "../core/entrances";
import { mix, useChapterMotion } from "../core/use-motion";
import { theme } from "@/styles/theme.generated";

/**
 * Entrances for a property page section. Children opt in with data-reveal:
 *   "wipe"  the photo is uncovered left to right (clip-path)
 *   "mask"  a frame opens upward while the photo settles from 1.15× scale
 *   "rise"  text lifts and fades in
 *   "rows"  the element's children step in one after another
 *   "map"   the nearby-places map draws itself: rings, routes, dots, names
 * data-delay="0.1" holds one back (photos side by side in a row).
 * Section labels, <Rise> titles and data-fade lines get the homepage's shared
 * entrances. Varied on purpose so a long page never repeats one move.
 * Text fades with opacity (never visibility), so screen readers and the
 * keyboard reach it before it plays. Static tier: none of it.
 */
export function Reveal({ children, className, as: Tag = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" }) {
  const root = useRef<HTMLDivElement & HTMLElement>(null);
  useChapterMotion(root, ({ gsap }) => {
    const at = (el: Element, start = "top 85%") => ({ trigger: el, start, once: true });
    const delay = (el: HTMLElement) => Number(el.dataset.delay) || 0;

    // The photo's own hover zoom is a CSS transition on transform; switched off
    // while the entrance zoom plays, or the two fight and the settle drags.
    const settle = (img: Element | null, from: number, duration: number, el: HTMLElement) => {
      if (!(img instanceof HTMLElement)) return;
      gsap.fromTo(img, { scale: from }, {
        scale: 1, duration, ease: "expo.out", delay: delay(el), scrollTrigger: at(el),
        onStart: () => void (img.style.transition = "none"),
        onComplete: () => {
          img.style.removeProperty("transition");
          gsap.set(img, { clearProps: "transform" });
        },
      });
    };

    gsap.utils.toArray<HTMLElement>("[data-reveal=wipe]").forEach((el) => {
      gsap.fromTo(el, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 1.6, ease: "expo.inOut", delay: delay(el), clearProps: "clipPath", scrollTrigger: at(el) });
      settle(el.querySelector("img"), 1.08, 2.2, el);
    });
    gsap.utils.toArray<HTMLElement>("[data-reveal=mask]").forEach((el) => {
      gsap.fromTo(el, { clipPath: "inset(100% 0 0 0)" }, { clipPath: "inset(0% 0 0 0)", duration: 1.4, ease: "expo.out", delay: delay(el), clearProps: "clipPath", scrollTrigger: at(el) });
      settle(el.querySelector("img"), 1.15, 2, el);
    });
    gsap.utils.toArray<HTMLElement>("[data-reveal=rise]").forEach((el) =>
      gsap.from(el, { y: 40, opacity: 0, duration: 1.2, ease: "expo.out", delay: delay(el), scrollTrigger: at(el) }),
    );
    gsap.utils.toArray<HTMLElement>("[data-reveal=rows]").forEach((el) =>
      gsap.from(el.children, { y: 18, opacity: 0, duration: 0.9, stagger: 0.07, ease: "expo.out", scrollTrigger: at(el, "top 88%") }),
    );
    gsap.utils.toArray<HTMLElement>("[data-reveal=map]").forEach((el) => {
      const tl = gsap.timeline({ scrollTrigger: at(el, "top 80%") });
      tl.from(el.querySelectorAll("[data-mm-ring]"), { scale: 0, opacity: 0, transformOrigin: "50% 50%", duration: 1.4, stagger: 0.12, ease: "expo.out" }, 0)
        .from(el.querySelectorAll("[data-mm-route]"), { attr: { "stroke-dashoffset": 1 }, duration: 0.9, stagger: 0.1, ease: "power2.inOut" }, 0.3)
        .from(el.querySelectorAll("[data-mm-dot]"), { scale: 0, transformOrigin: "50% 50%", duration: 0.5, stagger: 0.1, ease: "back.out(3)" }, 0.9)
        .from(el.querySelectorAll("[data-mm-tag]"), { opacity: 0, duration: 0.6, stagger: 0.1, ease: "power2.out" }, 1.05);
    });

    entrances(gsap);
  });
  return (
    <Tag ref={root} className={className}>
      {children}
    </Tag>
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
