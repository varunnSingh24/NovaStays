"use client";

import { useMemo, useRef } from "react";
import type { HomePhoto } from "@/features/homepage/data";
import { photoSrc } from "@/features/photos/keys";
import { NovaImage } from "@/ui/nova-image";
import { cx } from "@/ui/primitives";
import { useWebGLScene } from "../canvas/registry";
import { useChapterMotion } from "../core/use-motion";

/**
 * 01 — The Arrival. The hero seen through a tall, flat-topped doorway. On
 * scroll the doorway opens past the viewport (you walk through it) while the
 * headline rises from behind its masks and drifts away.
 * Static tier: the doorway and headline as rendered, no pin.
 */
export function Arrival({ headline, kicker, hero, preview }: { headline: string[]; kicker: string | null; hero: HomePhoto | null; preview: boolean }) {
  const root = useRef<HTMLElement>(null);
  const door = useRef<HTMLDivElement>(null);
  const progress = useRef({ progress: 0 });

  // Full tier: the same photo in WebGL with depth parallax, drawn over the doorway.
  const sized = Boolean(hero?.width && hero?.height);
  const scene = useMemo(
    () => ({
      url: hero ? photoSrc(hero, 1600) : "",
      depthUrl: null,
      ratio: hero?.width && hero.height ? hero.width / hero.height : 1.5,
      focal: [hero?.focalX ?? 0.5, hero?.focalY ?? 0.5],
      state: progress,
    }),
    [hero],
  );
  const webgl = useWebGLScene("arrival", door, scene, sized);

  useChapterMotion(root, ({ gsap, tier }) => {
    const img = root.current!.querySelector<HTMLElement>("[data-door] img");
    const lines = gsap.utils.toArray<HTMLElement>("[data-line]");

    // Lines rise on load (not scrubbed).
    gsap.from(lines, { yPercent: 112, duration: 1.5, stagger: 0.12, ease: "expo.out", delay: document.documentElement.dataset.preloading ? 1.6 : 0.15 });
    if (kicker) gsap.from("[data-kicker]", { autoAlpha: 0, y: 12, duration: 1.2, delay: 0.6 });

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: root.current, start: "top top", end: "bottom bottom", scrub: 0.6,
        onUpdate: (self) => void (progress.current.progress = self.progress),
      },
      defaults: { ease: "none" },
    });
    // From doorway to full bleed: the inset shrinks to nothing and the corners square off.
    tl.fromTo(door.current, { "--open": 0 }, { "--open": 1, duration: 0.62 }, 0)
      .fromTo(img, { scale: 1.14 }, { scale: 1, duration: 1 }, 0)
      .to("[data-headline]", { yPercent: -35, autoAlpha: 0, duration: 0.5 }, 0.05)
      .to("[data-scrollcue]", { autoAlpha: 0, duration: 0.1 }, 0);
    if (tier === "full") tl.to(img, { yPercent: 4, duration: 1 }, 0); // gentle depth drift (WebGL adds real parallax)
  });

  return (
    <section
      ref={root}
      id="arrival"
      aria-label="Arrival"
      data-webgl={webgl ? "on" : undefined}
      className={cx("relative h-[100svh]", hero ? "full:h-[220svh] lite:h-[150svh]" : "full:h-[150svh] lite:h-[120svh]")}
    >
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        <div
          ref={door}
          data-door
          data-webgl-clear
          className="absolute inset-0 overflow-hidden bg-base-raised [--door-r0:0.9rem] [--door-top0:13svh] [--door-x0:max(var(--spacing-margin),calc(50%_-_min(19vw,15rem)))] md:[--door-x0:calc(50%_-_min(14vw,13rem))]"
          style={{
            // --open: 0 = doorway, 1 = full bleed. Everything derives from it in CSS.
            clipPath:
              "inset(calc(var(--door-top0) * (1 - var(--open, 0))) calc(var(--door-x0) * (1 - var(--open, 0))) 0 calc(var(--door-x0) * (1 - var(--open, 0))) round calc(var(--door-r0) * (1 - var(--open, 0))) calc(var(--door-r0) * (1 - var(--open, 0))) 0 0)",
            backgroundColor: hero?.dominantColor ?? undefined,
          }}
        >
          {hero ? (
            <div data-dom-fallback className="h-full w-full">
              <NovaImage photo={hero} sizes="100vw" priority className="h-full w-full will-change-transform" />
            </div>
          ) : (
            // No hero photo yet: light through the doorway, not an empty box.
            <div aria-hidden className="door-light" />
          )}
        </div>

        {/* Mist rising from the bottom of the doorway: the headline stays readable over any photo. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[60%] bg-gradient-to-t from-base via-base/75 to-transparent" />

        <div data-headline className="pointer-events-none relative z-10 flex h-full flex-col justify-end gap-6 px-[var(--spacing-margin)] pb-[max(2.5rem,8svh)]">
          {kicker ? (
            <p data-kicker className="label text-muted">
              {kicker}
            </p>
          ) : null}
          <h1 className="display text-display-hero text-text">
            {headline.map((l, i) => (
              <span key={i} className="block overflow-hidden pb-[0.06em]">
                <span data-line className={cx("block", preview && /^\s*\[/.test(l) && "opacity-50")}>
                  {l}
                </span>
              </span>
            ))}
          </h1>
        </div>

        <p data-scrollcue aria-hidden className="label absolute right-[var(--spacing-margin)] bottom-[max(2.5rem,8svh)] z-10 hidden flex-col items-center gap-3 text-muted md:flex">
          Scroll
          <span className="scrollcue-line" />
        </p>
      </div>
    </section>
  );
}
