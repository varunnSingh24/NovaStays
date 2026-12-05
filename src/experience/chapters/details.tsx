"use client";

import { useRef } from "react";
import type { Homepage } from "@/features/homepage/data";
import { NovaImage } from "@/ui/nova-image";
import { Rise, SectionLabel, cx } from "@/ui/primitives";
import { entrances } from "../core/entrances";
import { sectionTint, useChapterMotion } from "../core/use-motion";

type Data = Homepage["details"];

/** Wipe directions, rotated so no two neighbours enter the same way. */
const WIPES = ["inset(0 100% 0 0)", "inset(100% 0 0 0)", "inset(0 0 0 100%)", "inset(0 0 100% 0)", "inset(0 50% 0 50%)"];
const LAYOUT = ["md:w-[86%]", "md:ml-auto md:w-[62%]", "md:w-[74%]", "md:ml-[18%] md:w-[70%]", "md:w-full"];
const RATIO = ["aspect-[4/3]", "aspect-[3/4]", "aspect-[16/10]", "aspect-[4/5]", "aspect-[21/9]"];

/**
 * 05 — The Details. Sticky text on the left; on the right, close-ups enter
 * with clip-path wipes from varying directions, then drift in a slow Ken Burns
 * while in view. Facts count up from zero, using real numbers.
 */
export function Details({ index, data }: { index: number; data: Data }) {
  const root = useRef<HTMLElement>(null);

  useChapterMotion(root, ({ gsap, ScrollTrigger, el }) => {
    sectionTint(ScrollTrigger, el, data.photos[0]?.dominantColor);
    gsap.utils.toArray<HTMLElement>("[data-detail]").forEach((fig, i) => {
      const frame = fig.querySelector<HTMLElement>("[data-frame]")!;
      const img = fig.querySelector("img");
      gsap.fromTo(frame, { clipPath: WIPES[i % WIPES.length] }, {
        clipPath: "inset(0% 0% 0% 0%)", duration: 1.6, ease: "expo.inOut",
        scrollTrigger: { trigger: fig, start: "top 82%" },
      });
      gsap.fromTo(img, { scale: 1.16, xPercent: i % 2 ? 2 : -2 }, {
        scale: 1.02, xPercent: 0, ease: "none",
        scrollTrigger: { trigger: fig, start: "top bottom", end: "bottom top", scrub: true },
      });
    });
    gsap.utils.toArray<HTMLElement>("[data-count]").forEach((n) => {
      const to = Number(n.dataset.count);
      const decimals = (n.dataset.count!.split(".")[1] ?? "").length;
      const obj = { v: 0 };
      gsap.to(obj, {
        v: to, duration: 1.8, ease: "expo.out",
        scrollTrigger: { trigger: n, start: "top 88%" },
        onUpdate: () => (n.textContent = obj.v.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })),
      });
    });
    entrances(gsap);
  });

  return (
    <section ref={root} id="details" aria-labelledby="details-title" className="grid-12 gap-y-16 py-[var(--spacing-section)]">
      <div className="col-span-12 md:col-span-4">
        <div className="flex flex-col gap-8 md:sticky md:top-[18svh]">
          <SectionLabel index={index}>The Details</SectionLabel>
          <h2 id="details-title" className="display text-display-lg">
            <Rise>{data.title}</Rise>
          </h2>
          {data.intro ? <p data-fade="0.15" className="prose-body text-muted">{data.intro}</p> : null}
          {data.facts.length ? (
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-8 border-t border-base-line pt-8">
              {data.facts.map((f) => (
                <div key={f.label} className="flex flex-col gap-1">
                  <dt className="label text-muted">{f.label}</dt>
                  <dd className="display tabular text-display-md">
                    {f.prefix ? <span>{f.prefix} </span> : null}
                    <span data-count={f.value}>{f.value.toLocaleString("en-IN")}</span>
                    {f.unit ? <span className="ml-1 text-2xl text-muted">{f.unit}</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </div>
      <div className="col-span-12 flex flex-col gap-[clamp(3rem,10vw,9rem)] md:col-span-7 md:col-start-6">
        {data.photos.map((p, i) => (
          <figure key={p.id} data-detail className={cx("flex flex-col gap-3", LAYOUT[i % LAYOUT.length])}>
            <div data-frame className={cx("overflow-hidden", RATIO[i % RATIO.length])} style={{ backgroundColor: p.dominantColor ?? undefined }}>
              <NovaImage photo={p} sizes="(min-width: 768px) 55vw, 100vw" className="h-full w-full" />
            </div>
            {p.caption || p.roomLabel ? <figcaption className="label text-muted">{p.caption ?? p.roomLabel}</figcaption> : null}
          </figure>
        ))}
      </div>
    </section>
  );
}
