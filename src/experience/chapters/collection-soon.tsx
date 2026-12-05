"use client";

import Link from "next/link";
import { useRef } from "react";
import { SectionLabel, cx } from "@/ui/primitives";
import { entrances } from "../core/entrances";
import { useChapterMotion } from "../core/use-motion";

const WORDS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

/**
 * The Collection before any residence is published. Uses only the real count
 * of residences in the admin, so it stays true, and disappears by itself the
 * moment the first one is published.
 */
export function CollectionSoon({ index, title, count, contactable }: { index: number; title: string; count: number; contactable: boolean }) {
  const root = useRef<HTMLElement>(null);
  const n = WORDS[count - 1] ?? String(count);

  useChapterMotion(root, ({ gsap }) => {
    gsap.from("[data-line] > span", { yPercent: 105, duration: 1.3, stagger: 0.08, ease: "expo.out", scrollTrigger: { trigger: root.current, start: "top 70%" } });
    gsap.from("[data-frame]", { autoAlpha: 0, scale: 0.96, duration: 1.6, stagger: 0.12, ease: "expo.out", scrollTrigger: { trigger: root.current, start: "top 70%" } });
    entrances(gsap);
  });

  return (
    <section ref={root} id="collection" aria-labelledby="collection-title" className="relative overflow-hidden py-[var(--spacing-section)]">
      <div className="grid-12 items-end gap-y-16">
        <div className="col-span-12 md:col-span-6">
          <SectionLabel index={index}>{title}</SectionLabel>
          <h2 id="collection-title" className="display mt-8 text-[clamp(2.5rem,6vw,5.25rem)] leading-[1.02]">
            <span data-line className="block overflow-hidden pb-[0.08em]"><span className="block">{n} residence{count > 1 ? "s" : ""},</span></span>
            <span data-line className="block overflow-hidden pb-[0.08em]"><span className="block text-accent">opening soon.</span></span>
          </h2>
          <p className="mt-8 max-w-[38ch] text-muted">Each one is being readied for booking.{contactable ? " Until then, ask us about dates directly." : ""}</p>
          {contactable ? <Link href="/contact" className="label mt-10 inline-flex items-center gap-3 border-b border-accent pb-1 text-text transition-colors hover:text-accent">
            Ask about dates <span aria-hidden>→</span>
          </Link> : null}
        </div>
        {/* Doorways, one per residence (up to three): an outline, waiting for its photograph. */}
        <div aria-hidden className="col-span-12 flex items-end justify-center gap-4 md:col-span-6 md:justify-end md:gap-6">
          {Array.from({ length: Math.min(count, 3) }, (_, i) => (
            <div key={i} data-frame className={cx("relative aspect-[3/5] w-[30%] max-w-52 overflow-hidden rounded-t-full border border-base-line", i === 1 && "mb-10")}>
              <div className="door-light" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
