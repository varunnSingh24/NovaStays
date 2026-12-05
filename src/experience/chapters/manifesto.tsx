"use client";

import { useRef } from "react";
import type { HomePhoto } from "@/features/homepage/data";
import { photoSrc } from "@/features/photos/keys";
import { SectionLabel } from "@/ui/primitives";
import { entrances } from "../core/entrances";
import { useChapterMotion } from "../core/use-motion";

/**
 * 02 — Manifesto. Words brighten from 15% to full as they pass, one by one.
 * Behind them, the next chapter's photo drifts, heavily blurred.
 * Words are split in the markup (server-rendered), so nothing shifts on hydrate.
 */
export function Manifesto({ index, lines, background }: { index: number; lines: string[]; background: HomePhoto | null }) {
  const root = useRef<HTMLElement>(null);

  useChapterMotion(root, ({ gsap }) => {
    const words = gsap.utils.toArray<HTMLElement>("[data-word]");
    gsap.set(words, { opacity: 0.15 });
    gsap.to(words, {
      opacity: 1,
      ease: "none",
      stagger: 0.1,
      scrollTrigger: { trigger: "[data-text]", start: "top 78%", end: "bottom 42%", scrub: true },
    });
    gsap.fromTo("[data-bg]", { yPercent: -8 }, { yPercent: 8, ease: "none", scrollTrigger: { trigger: root.current, start: "top bottom", end: "bottom top", scrub: true } });
    entrances(gsap);
  });

  return (
    <section ref={root} id="manifesto" aria-labelledby="manifesto-label" className="relative overflow-hidden py-[var(--spacing-section)]">
      {background ? (
        <div aria-hidden className="absolute inset-[-10%] opacity-30">
          <div
            data-bg
            className="manifesto-drift h-full w-full bg-cover bg-center blur-[48px] saturate-[.8]"
            style={{ backgroundImage: `url(${photoSrc(background, 480)})`, backgroundColor: background.dominantColor ?? undefined }}
          />
        </div>
      ) : null}
      <div className="grid-12 relative gap-y-12">
        <SectionLabel index={index} className="col-span-12" >
          <span id="manifesto-label">Manifesto</span>
        </SectionLabel>
        <p data-text className="display col-span-12 text-display-lg text-text md:col-span-11 md:col-start-2">
          {lines.map((l, i) => (
            <span key={i} className="block">
              {l.split(/(\s+)/).map((w, j) => (w.trim() ? <span key={j} data-word className="inline-block">{w}</span> : w))}
            </span>
          ))}
        </p>
      </div>
    </section>
  );
}
