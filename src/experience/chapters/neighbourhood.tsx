"use client";

import { useRef } from "react";
import type { Homepage } from "@/features/homepage/data";
import { SectionLabel } from "@/ui/primitives";
import { useChapterMotion } from "../core/use-motion";

type Data = Homepage["neighbourhood"];

const KIND: Record<string, string> = {
  AIRPORT: "Airport", RAIL: "Station", BUSINESS: "Business district", CAFE: "Café", DINING: "Dining", HOSPITAL: "Hospital", LANDMARK: "Landmark", OTHER: "Place",
};

/** Local projection: kilometres east/north of the centre. */
function km(c: { lat: number; lng: number }, p: { lat: number; lng: number }) {
  return { x: (p.lng - c.lng) * 111.32 * Math.cos((c.lat * Math.PI) / 180), y: (p.lat - c.lat) * 110.57 };
}

/**
 * 07 — The Neighbourhood. A quiet, line-drawn map centred on the residence:
 * distance rings, and places that appear nearest-first as you scroll, each with
 * its travel time. Distances use a square-root scale so the café down the road
 * and the airport 30 km away both fit on one screen.
 */
export function Neighbourhood({ index, data }: { index: number; data: Data }) {
  const root = useRef<HTMLElement>(null);
  const c = data.centre!;
  const pts = data.places.map((p) => ({ ...p, ...km(c, p) }));
  const maxKm = Math.max(1, ...pts.map((p) => Math.hypot(p.x, p.y)));
  const R = 44; // viewBox radius used by the furthest place
  const scale = (d: number) => (Math.sqrt(d) / Math.sqrt(maxKm)) * R;
  const placed = pts.map((p) => {
    const d = Math.hypot(p.x, p.y) || 0.001;
    const r = scale(d);
    return { ...p, sx: (p.x / d) * r, sy: (-p.y / d) * r };
  });
  const rings = [1, 5, 15, 40].filter((k) => k < maxKm * 1.2);

  useChapterMotion(root, ({ gsap }) => {
    gsap.from("[data-ring]", { scale: 0, transformOrigin: "50% 50%", stagger: 0.12, duration: 1.4, ease: "expo.out", scrollTrigger: { trigger: "[data-map]", start: "top 75%" } });
    const tl = gsap.timeline({ scrollTrigger: { trigger: "[data-map]", start: "top 60%", end: "bottom 60%", scrub: 0.6 } });
    gsap.utils.toArray<SVGGElement>("[data-pin]").forEach((pin, i) => {
      tl.from(pin.querySelector("[data-route]"), { attr: { "stroke-dashoffset": 1 }, duration: 0.6 }, i * 0.4)
        .from(pin.querySelector("[data-dot]"), { scale: 0, transformOrigin: "50% 50%", duration: 0.3, ease: "back.out(3)" }, i * 0.4 + 0.4)
        .from(pin.querySelector("[data-tag]"), { autoAlpha: 0, x: -4, duration: 0.3 }, i * 0.4 + 0.5);
    });
  });

  return (
    <section ref={root} id="neighbourhood" aria-labelledby="nb-title" className="grid-12 gap-y-12 py-[var(--spacing-section)]">
      <div className="col-span-12 flex flex-col gap-6 md:col-span-4">
        <SectionLabel index={index}>The Neighbourhood</SectionLabel>
        <h2 id="nb-title" className="display text-display-lg">{data.title}</h2>
        {data.intro ? <p className="prose-body text-stone">{data.intro}</p> : null}
        <ol className="mt-4 flex flex-col border-t border-ink-line">
          {data.places.map((p) => (
            <li key={p.id} className="flex items-baseline justify-between gap-4 border-b border-ink-line py-3">
              <span className="text-bone">{p.name}</span>
              <span className="label tabular shrink-0 text-stone">
                {p.minutes} min {p.mode === "walk" ? "on foot" : "by car"}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div data-map className="col-span-12 md:col-span-7 md:col-start-6">
        <svg viewBox="-50 -50 100 100" className="w-full" role="img" aria-label={`Map of places near the residence: ${data.places.map((p) => `${p.name}, ${p.minutes} minutes`).join("; ")}`}>
          {rings.map((k) => (
            <g key={k} data-ring>
              <circle r={scale(k)} fill="none" stroke="var(--color-ink-line)" strokeWidth="0.25" />
              <text x={scale(k) + 0.6} y={-0.6} fontSize="1.6" fill="var(--color-stone)" fontFamily="var(--font-sans)">{k} km</text>
            </g>
          ))}
          {placed.map((p) => (
            <g key={p.id} data-pin>
              <line data-route x1="0" y1="0" x2={p.sx} y2={p.sy} stroke="var(--color-brass)" strokeOpacity=".5" strokeWidth="0.2" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />
              <circle data-dot cx={p.sx} cy={p.sy} r="0.9" fill="var(--color-bone)" />
              <g data-tag>
                <text x={p.sx + 1.8} y={p.sy - 0.4} fontSize="2" fill="var(--color-bone)" fontFamily="var(--font-sans)">{p.name}</text>
                <text x={p.sx + 1.8} y={p.sy + 2.2} fontSize="1.5" fill="var(--color-stone)" fontFamily="var(--font-sans)" letterSpacing=".1em">
                  {KIND[p.category].toUpperCase()} · {p.minutes} MIN
                </text>
              </g>
            </g>
          ))}
          <circle r="1.6" fill="var(--color-brass)" />
          <circle r="3.6" fill="none" stroke="var(--color-brass)" strokeOpacity=".4" strokeWidth="0.25" />
        </svg>
      </div>
    </section>
  );
}
