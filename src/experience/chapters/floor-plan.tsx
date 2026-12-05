"use client";

import { useMemo, useRef, useState } from "react";
import type { getFeaturedFloorPlan } from "@/features/homepage/data";
import { Dialog } from "@/ui/dialog";
import { NovaImage } from "@/ui/nova-image";
import { Rise, SectionLabel } from "@/ui/primitives";
import { TransitionLink } from "../transitions/curtain";
import { useWebGLScene } from "../canvas/registry";
import { entrances } from "../core/entrances";
import { useChapterMotion } from "../core/use-motion";

type Plan = NonNullable<Awaited<ReturnType<typeof getFeaturedFloorPlan>>>;

/**
 * 06 — Floor plan to space. The plan draws itself, then tilts into an
 * isometric view (the WebGL tier extrudes real walls on top). Hotspots open the
 * room's photo. Works for any residence that has a plan.
 */
export function FloorPlan({ index, title, intro, plan }: { index: number; title: string; intro: string | null; plan: Plan }) {
  const root = useRef<HTMLElement>(null);
  const [open, setOpen] = useState<Plan["hotspots"][number] | null>(null);
  const vb = (plan.markup.match(/viewBox="([^"]+)"/)?.[1] ?? "0 0 1000 1000").split(/[\s,]+/).map(Number);
  const box = useRef<HTMLDivElement>(null);
  const labelBox = useRef<HTMLDivElement>(null);
  const progress = useRef({ progress: 0 });
  const scene = useMemo(
    () => ({
      markup: plan.markup,
      viewBox: vb,
      wallHeight: plan.wallHeightM / plan.metresPerUnit,
      rooms: plan.rooms,
      hotspots: plan.hotspots.map((h) => ({ x: h.x, y: h.y })),
      state: progress,
      labels: () => Array.from(labelBox.current?.children ?? []) as HTMLElement[],
      onHotspot: (i: number) => setOpen(plan.hotspots[i] ?? null),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan],
  );
  const webgl = useWebGLScene("floorplan", box, scene);

  useChapterMotion(root, ({ gsap, tier }) => {
    const walls = gsap.utils.toArray<SVGGeometryElement>("[data-plan] #walls *");
    walls.forEach((w) => w.setAttribute("pathLength", "1"));
    gsap.set(walls, { strokeDasharray: 1, strokeDashoffset: 1, fillOpacity: 0 });
    const tl = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: root.current, start: "top top", end: tier === "full" ? "+=240%" : "+=140%", pin: "[data-stage]", scrub: 0.6,
        onUpdate: (self) => {
          progress.current.progress = self.progress;
          // Past the 2D drawing, the WebGL walls take over (full tier only).
          root.current?.toggleAttribute("data-fp-3d", tier === "full" && self.progress > 0.42);
        },
      },
    });
    tl.to(walls, { strokeDashoffset: 0, duration: 1, stagger: 0.02 }).to(walls, { fillOpacity: 1, duration: 0.4 });
    if (tier === "full") {
      tl.to({}, { duration: 1.9 }); // the 3D part plays in WebGL over this stretch
    } else {
      tl.to("[data-plan-tilt]", { rotateX: 52, rotateZ: -38, scale: 0.92, duration: 1, ease: "power2.inOut" })
        .from("[data-room-label]", { autoAlpha: 0, y: 10, stagger: 0.05, duration: 0.3 }, "-=0.3")
        .from("[data-hotspot]", { scale: 0, autoAlpha: 0, stagger: 0.06, duration: 0.3, ease: "back.out(2)" }, "-=0.1");
    }
    entrances(gsap);
  });

  return (
    <section ref={root} id="floor-plan" aria-labelledby="fp-title" className="group/fp relative" data-webgl={webgl ? "on" : undefined}>
      <div data-stage className="grid-12 min-h-[100svh] content-center gap-y-10 py-[var(--spacing-section)] motion:py-[8svh]">
        <div className="col-span-12 flex flex-col gap-6 md:col-span-4">
          <SectionLabel index={index}>Floor plan</SectionLabel>
          <h2 id="fp-title" className="display text-display-lg"><Rise>{title}</Rise></h2>
          {intro ? <p data-fade="0.15" className="prose-body text-muted">{intro}</p> : null}
          <TransitionLink href={`/residences/${plan.unitSlug}`} label={plan.unitName} className="label self-start text-accent hover:text-text" data-cursor="view">
            {plan.unitName} →
          </TransitionLink>
        </div>
        <div className="col-span-12 [perspective:1600px] md:col-span-7 md:col-start-6">
          <div ref={box} data-plan-tilt className="relative [transform-style:preserve-3d] transition-opacity duration-500 [[data-webgl=on][data-fp-3d]_&>*]:opacity-0">
            <div
              data-plan
              aria-hidden
              className="[&_svg]:h-auto [&_svg]:w-full [&_#walls_*]:fill-text [&_#walls_*]:stroke-text [&_#walls_*]:[stroke-width:2] [&_#rooms_*]:fill-transparent [&_#rooms_*]:stroke-text/15"
              dangerouslySetInnerHTML={{ __html: plan.markup }}
            />
            <svg viewBox={vb.join(" ")} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
              {plan.rooms.map((r) => (
                <text key={r.label} data-room-label x={r.centroid[0]} y={r.centroid[1]} textAnchor="middle" fontSize={vb[2] / 42} fill="var(--uns-muted)" fontFamily="var(--uns-font-body)" letterSpacing="0.12em">
                  {r.label.toUpperCase()}
                </text>
              ))}
            </svg>
            {/* WebGL tier: room labels positioned each frame by the 3D scene. */}
            <div ref={labelBox} aria-hidden className="pointer-events-none absolute inset-0 opacity-0 [[data-webgl=on][data-fp-3d]_&]:!opacity-100">
              {plan.rooms.map((r) => (
                <span key={r.label} className="label absolute top-0 left-0 whitespace-nowrap text-text opacity-0">
                  {r.label}
                </span>
              ))}
            </div>
            {plan.hotspots.map((h) => (
              <button
                key={h.id}
                data-hotspot
                type="button"
                onClick={() => setOpen(h)}
                aria-label={`${h.roomLabel}: view photo`}
                data-cursor="view"
                className="absolute size-5 -translate-1/2 rounded-full border border-base bg-accent shadow-[0_0_0_6px_color-mix(in_oklab,var(--uns-accent)_25%,transparent)] transition-transform hover:scale-125"
                style={{ left: `${((h.x - vb[0]) / vb[2]) * 100}%`, top: `${((h.y - vb[1]) / vb[3]) * 100}%` }}
              />
            ))}
          </div>
        </div>
      </div>
      {open ? (
        <Dialog open onClose={() => setOpen(null)} title={open.roomLabel}>
          {open.photo ? <NovaImage photo={open.photo} sizes="34rem" className="aspect-[4/3] w-full" /> : <p className="text-muted">Photos of this room are on the residence page.</p>}
          <button className="label self-start text-muted hover:text-text" onClick={() => setOpen(null)}>Close</button>
        </Dialog>
      ) : null}
    </section>
  );
}
