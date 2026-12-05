"use client";

import { useRef } from "react";
import type { Homepage } from "@/features/homepage/data";
import { SectionLabel } from "@/ui/primitives";
import { entrances } from "../core/entrances";
import { useChapterMotion } from "../core/use-motion";

/**
 * 08 — Guest Words. Real reviews only; this chapter doesn't render at all
 * until some are published. A marquee steered by scroll velocity, slowing on
 * hover or keyboard focus. Static tier: a plain list of quotes.
 */
export function GuestWords({ index, title, reviews }: { index: number; title: string; reviews: Homepage["guestWords"]["reviews"] }) {
  const root = useRef<HTMLElement>(null);

  useChapterMotion(root, ({ gsap, ScrollTrigger }) => {
    const track = root.current!.querySelector<HTMLElement>("[data-track]")!;
    const half = track.scrollWidth / 2;
    let x = 0;
    let speed = 40; // px/s
    let target = 40;
    let dir = -1;
    const tick = (_t: number, dt: number) => {
      speed += (target - speed) * 0.06;
      x = (x + dir * speed * (dt / 1000)) % half;
      if (x > 0) x -= half;
      gsap.set(track, { x });
    };
    gsap.ticker.add(tick);
    const st = ScrollTrigger.create({
      trigger: root.current,
      onUpdate: (self) => {
        dir = self.direction === 1 ? -1 : 1;
        target = 40 + Math.min(260, Math.abs(self.getVelocity()) / 8);
        gsap.delayedCall(0.3, () => (target = 40));
      },
    });
    const slow = () => (target = 8);
    const resume = () => (target = 40);
    root.current!.addEventListener("pointerenter", slow);
    root.current!.addEventListener("pointerleave", resume);
    root.current!.addEventListener("focusin", () => (target = 0));
    root.current!.addEventListener("focusout", resume);
    entrances(gsap);
    return () => {
      gsap.ticker.remove(tick);
      st.kill();
    };
  });

  const quotes = reviews.map((r) => (
    <li key={r.id} className="flex shrink-0 items-baseline gap-10 pr-10">
      <blockquote className="display max-w-[70vw] text-display-md md:max-w-none md:text-[clamp(2rem,4vw,4.5rem)]">
        “{r.quote}”
      </blockquote>
      <p className="label shrink-0 text-muted">
        {r.authorName}
        {r.authorCity ? `, ${r.authorCity}` : ""}
      </p>
      <span aria-hidden className="h-px w-16 shrink-0 self-center bg-accent" />
    </li>
  ));

  return (
    <section ref={root} id="guest-words" aria-labelledby="gw-title" className="flex flex-col gap-12 overflow-hidden py-[var(--spacing-section)]">
      <div className="grid-12">
        <SectionLabel index={index} className="col-span-12">
          <span id="gw-title">{title}</span>
        </SectionLabel>
      </div>
      <ul data-track className="flex w-max motion:flex-nowrap still:w-auto still:flex-col still:gap-10 still:px-[var(--spacing-margin)]">
        {quotes}
        {/* Duplicate for a seamless loop; hidden from screen readers and the static layout. */}
        <li aria-hidden className="contents still:hidden">
          <ul className="flex">{quotes}</ul>
        </li>
      </ul>
    </section>
  );
}
