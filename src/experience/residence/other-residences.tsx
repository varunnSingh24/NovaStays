"use client";

import Link from "next/link";
import { ViewTransition, useRef, type PointerEvent } from "react";
import type { OtherResidence } from "@/features/units/public";
import { UNIT_TYPE_LABEL } from "@/features/units/labels";
import { formatINR } from "@/lib/money";
import { NovaImage } from "@/ui/nova-image";

/**
 * "Other residences": a horizontal row that snaps card to card. Swipe on
 * phones, drag or the arrows on desktop, Tab through the links anywhere.
 * Each photo shares a view-transition name with that residence's hero, so
 * opening one morphs the photo into the next page.
 */
export function OtherResidences({ items }: { items: OtherResidence[] }) {
  const row = useRef<HTMLOListElement>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  const by = (dir: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    const card = el.querySelector("li");
    el.scrollBy({ left: dir * ((card?.clientWidth ?? 300) + 24), behavior: "smooth" });
  };

  // Mouse drag to scroll (touch already scrolls natively).
  const down = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || !row.current) return;
    drag.current = { x: e.clientX, left: row.current.scrollLeft, moved: false };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || !row.current) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 5) d.moved = true;
    row.current.scrollLeft = d.left - dx;
  };
  const up = () => setTimeout(() => (drag.current = null), 0);

  return (
    <div className="flex flex-col gap-6">
      <ol
        ref={row}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        onClickCapture={(e) => drag.current?.moved && e.preventDefault()}
        data-lenis-prevent-horizontal
        className="flex snap-x snap-mandatory scroll-px-[var(--spacing-margin)] gap-6 overflow-x-auto px-[var(--spacing-margin)] pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((r, i) => (
          <li key={r.id} className="w-[78vw] shrink-0 snap-start sm:w-[44vw] lg:w-[28vw]">
            <Link href={`/residences/${r.slug}`} data-cursor="view" draggable={false} className="group flex flex-col gap-4 outline-offset-8">
              {/* Photos side by side open one after another (Reveal, on the page). */}
              <div data-reveal="mask" data-delay={Math.min(i, 3) * 0.12} className="relative aspect-[4/5] overflow-hidden" style={{ backgroundColor: r.cover?.dominantColor ?? "var(--uns-base-raised)" }}>
                {r.cover ? (
                  <ViewTransition name={`residence-${r.id}`} share="residence-morph" default="none">
                    <div className="absolute inset-0">
                      <NovaImage photo={r.cover} sizes="(min-width: 1024px) 28vw, (min-width: 640px) 44vw, 78vw" className="h-full w-full transition-transform duration-[1.4s] ease-[var(--ease-expo-out)] group-hover:scale-[1.03]" />
                    </div>
                  </ViewTransition>
                ) : null}
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <span className="flex items-baseline gap-3">
                  <span className="label tabular text-muted">{String(r.number).padStart(2, "0")}</span>
                  <span className="display text-3xl">{r.name}</span>
                </span>
                {r.fromNightlyPaise > 0 ? <span className="label tabular shrink-0 text-muted">From {formatINR(r.fromNightlyPaise)}</span> : null}
              </div>
              <span className="label text-muted">
                {UNIT_TYPE_LABEL[r.type]} · {r.maxGuests} guests
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <div className="hidden justify-end gap-6 px-[var(--spacing-margin)] md:flex">
        <button type="button" onClick={() => by(-1)} className="label text-muted hover:text-text" aria-label="Scroll back">
          ←
        </button>
        <button type="button" onClick={() => by(1)} className="label text-muted hover:text-text" aria-label="Scroll on">
          →
        </button>
      </div>
    </div>
  );
}
