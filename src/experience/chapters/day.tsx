"use client";

import { useMemo, useRef } from "react";
import { photoSrc } from "@/features/photos/keys";
import type { Homepage } from "@/features/homepage/data";
import { NovaImage } from "@/ui/nova-image";
import { SectionLabel } from "@/ui/primitives";
import { useWebGLScene } from "../canvas/registry";
import { theme } from "@/styles/theme.generated";
import { entrances } from "../core/entrances";
import { mix, useChapterMotion } from "../core/use-motion";

type Moment = Homepage["day"]["moments"][number];

const NAME = { DAWN: "Dawn", NOON: "Noon", GOLDEN: "Golden hour", NIGHT: "Night" } as const;
/**
 * Colour grade per moment: an overlay in soft-light, so the photo stays the photo.
 * Drawn from the theme: misty sage at dawn, clear light at noon, a warm earth
 * tone at golden hour, deep forest at night.
 */
const c = theme.colours;
const GRADE = { DAWN: c.textLine, NOON: c.baseRaised, GOLDEN: mix(c.danger, c.baseRaised, 0.35), NIGHT: c.text } as const;

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Analog clock: 4 hairline ticks, no numerals. Hands are set by rotation. */
function Clock({ time }: { time: string }) {
  const m = minutes(time);
  return (
    <svg data-clock viewBox="-50 -50 100 100" className="size-20 md:size-24" role="img" aria-label={`Clock showing ${time}`}>
      <circle r="47" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="0.75" />
      {[0, 90, 180, 270].map((a) => (
        <line key={a} x1="0" y1="-47" x2="0" y2="-41" stroke="currentColor" strokeWidth="0.75" transform={`rotate(${a})`} />
      ))}
      <line data-hour x1="0" y1="4" x2="0" y2="-24" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" style={{ transform: `rotate(${(m / 720) * 360}deg)` }} />
      <line data-minute x1="0" y1="6" x2="0" y2="-36" stroke="currentColor" strokeWidth="0.75" strokeLinecap="round" style={{ transform: `rotate(${(m % 60) * 6}deg)` }} />
      <circle r="1.6" fill="var(--uns-accent)" />
    </svg>
  );
}

/**
 * 04 — A Day at Urban Nova. Pinned: dawn → noon → golden hour → night.
 * Photos cross-fade, a colour grade warms and cools, the clock turns with the
 * scroll, one line per moment. Static tier: four frames, one after another.
 */
export function Day({ index, title, moments }: { index: number; title: string; moments: Moment[] }) {
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const progress = useRef({ progress: 0 });
  const scene = useMemo(
    () => ({
      moments: moments.map((m) => ({
        slot: m.slot,
        url: m.photo ? photoSrc(m.photo, 1600) : "",
        ratio: m.photo?.width && m.photo.height ? m.photo.width / m.photo.height : 1.5,
        focal: [m.photo?.focalX ?? 0.5, m.photo?.focalY ?? 0.5],
      })),
      state: progress,
    }),
    [moments],
  );
  const webgl = useWebGLScene("day", stage, scene, moments.every((m) => m.photo));

  useChapterMotion(root, ({ gsap, tier }) => {
    const frames = gsap.utils.toArray<HTMLElement>("[data-frame]");
    const lines = gsap.utils.toArray<HTMLElement>("[data-moment]");
    const grade = root.current!.querySelector<HTMLElement>("[data-grade]")!;
    const hour = root.current!.querySelector<SVGElement>("[data-hour]")!;
    const minute = root.current!.querySelector<SVGElement>("[data-minute]")!;
    const n = moments.length;

    gsap.set(frames.slice(1), { autoAlpha: 0 });
    gsap.set(lines.slice(1), { autoAlpha: 0, yPercent: 60 });
    gsap.set(grade, { backgroundColor: GRADE[moments[0].slot] });

    // One continuous clock: total minutes from the first to the last moment.
    const t0 = minutes(moments[0].time);
    const clock = { m: t0 };
    const setClock = () => {
      gsap.set(hour, { rotate: (clock.m / 720) * 360, transformOrigin: "50% 50%" });
      gsap.set(minute, { rotate: (clock.m % 60) * 6, transformOrigin: "50% 50%" });
    };
    setClock();

    const tl = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: root.current, start: "top top", end: `+=${(tier === "full" ? 110 : 70) * n}%`, pin: "[data-stage]", scrub: tier === "full" ? 0.8 : 0.4,
        onUpdate: (self) => void (progress.current.progress = self.progress * (n - 1)),
      },
    });
    for (let i = 1; i < n; i++) {
      const at = i - 1;
      tl.to(frames[i], { autoAlpha: 1, duration: 0.6 }, at + 0.25)
        .fromTo(frames[i].querySelector("img"), { scale: 1.08 }, { scale: 1, duration: 1.2 }, at + 0.25)
        .to(grade, { backgroundColor: GRADE[moments[i].slot], duration: 0.6 }, at + 0.25)
        .to(lines[i - 1], { autoAlpha: 0, yPercent: -60, duration: 0.3 }, at + 0.2)
        .to(lines[i], { autoAlpha: 1, yPercent: 0, duration: 0.35 }, at + 0.5);
    }
    const end = minutes(moments[n - 1].time);
    tl.to(clock, { m: end < t0 ? end + 1440 : end, duration: n - 1 + 0.6, onUpdate: setClock }, 0);
    entrances(gsap);
  });

  return (
    <section ref={root} id="day" aria-labelledby="day-title" className="relative" data-webgl={webgl ? "on" : undefined}>
      <div ref={stage} data-stage className="relative motion:h-[100svh] motion:overflow-hidden">
        {/* Photos: stacked when moving, one after another when static. */}
        <div data-dom-fallback className="still:flex still:flex-col still:gap-[var(--spacing-gutter)]">
          {moments.map((m) => (
            <figure key={m.slot} data-frame className="relative h-[100svh] motion:absolute motion:inset-0">
              {m.photo ? <NovaImage photo={m.photo} sizes="100vw" className="h-full w-full" alt={m.photo.altText ?? NAME[m.slot]} /> : null}
              <figcaption className="sr-only">
                {NAME[m.slot]}, {m.time}. {m.line}
              </figcaption>
            </figure>
          ))}
        </div>
        <div data-grade aria-hidden className="pointer-events-none absolute inset-0 opacity-45 mix-blend-soft-light still:hidden [[data-webgl=on]_&]:hidden" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-base/75 via-base/10 to-base/40 still:hidden" />

        {/* Bottom padding keeps the captions clear of the "Check availability" pill. */}
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between pt-[var(--spacing-margin)] pb-[calc(var(--spacing-margin)+4.5rem)] still:hidden">
          <div className="grid-12 items-start gap-y-4">
            <SectionLabel index={index} className="col-span-8">
              <span id="day-title">{title}</span>
            </SectionLabel>
            <div className="col-span-4 flex justify-end text-text">
              <Clock time={moments[0].time} />
            </div>
          </div>
          <div className="grid-12">
            <div className="relative col-span-12 h-[2.6em] overflow-hidden text-display-md md:col-span-9">
              {moments.map((m) => (
                <p key={m.slot} data-moment className="display absolute inset-x-0 bottom-0 text-text">
                  <span className="label mr-4 align-middle text-text/70 tabular">{m.time}</span>
                  {m.line ?? NAME[m.slot]}
                </p>
              ))}
            </div>
          </div>
        </div>

        {/* Static captions (visible only without motion). */}
        <ol className="grid-12 gap-y-4 py-10 motion:hidden">
          <li className="col-span-12">
            <SectionLabel index={index}>{title}</SectionLabel>
          </li>
          {moments.map((m) => (
            <li key={m.slot} className="display col-span-12 text-2xl md:col-span-6">
              <span className="label mr-3 text-muted tabular">{m.time}</span>
              {m.line ?? NAME[m.slot]}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
