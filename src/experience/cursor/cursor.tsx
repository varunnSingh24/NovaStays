"use client";

import { useEffect, useRef, useState } from "react";
import { withGsap } from "../core/gsap";
import { useMotionAllowed } from "../core/experience";

/**
 * Dot + lagging ring. Elements opt in with data-cursor="view|drag|book" and an
 * optional data-cursor-label. Fine pointers only, never over form fields, and
 * not at all under reduced motion.
 */
export function Cursor() {
  const allowed = useMotionAllowed();
  const [fine, setFine] = useState(false);
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(pointer: fine)");
    const set = () => setFine(mq.matches);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);

  const on = allowed && fine;

  useEffect(() => {
    if (!on || !dot.current || !ring.current || !label.current) return;
    // Hold the elements, not the refs: React clears refs on unmount slightly before
    // this effect's cleanup runs, and a pointer event can land in between.
    const dotEl = dot.current;
    const ringEl = ring.current;
    const labelEl = label.current;
    return withGsap(({ gsap }) => {
    const root = document.documentElement;
    root.classList.add("has-cursor");
    const dx = gsap.quickTo(dotEl, "x", { duration: 0.08, ease: "power3" });
    const dy = gsap.quickTo(dotEl, "y", { duration: 0.08, ease: "power3" });
    const rx = gsap.quickTo(ringEl, "x", { duration: 0.35, ease: "power3" });
    const ry = gsap.quickTo(ringEl, "y", { duration: 0.35, ease: "power3" });
    let mode = "";
    let shown = false;

    const setMode = (next: string, text: string) => {
      if (next === mode && labelEl.textContent === text) return;
      mode = next;
      labelEl.textContent = text;
      ringEl.dataset.mode = next;
      gsap.to(ringEl, { scale: next ? 2.45 : 1, duration: 0.45, ease: "expo.out" });
      gsap.to(labelEl, { autoAlpha: next ? 1 : 0, duration: 0.25 });
      gsap.to(dotEl, { scale: next ? 0 : 1, duration: 0.25 });
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (!shown) {
        shown = true;
        gsap.set([dotEl, ringEl], { x: e.clientX, y: e.clientY });
        gsap.to([dotEl, ringEl], { autoAlpha: 1, duration: 0.3 });
      }
      dx(e.clientX);
      dy(e.clientY);
      rx(e.clientX);
      ry(e.clientY);
    };
    const over = (e: PointerEvent) => {
      const t = e.target as Element | null;
      const field = t?.closest("input, textarea, select, [contenteditable=true]");
      if (field) {
        gsap.to([dotEl, ringEl], { autoAlpha: 0, duration: 0.15 });
        return;
      }
      if (shown) gsap.to([dotEl, ringEl], { autoAlpha: 1, duration: 0.15 });
      const el = t?.closest<HTMLElement>("[data-cursor]");
      const kind = el?.dataset.cursor ?? "";
      const text = el?.dataset.cursorLabel ?? { view: "View", drag: "Drag", book: "Book" }[kind] ?? "";
      const interactive = !kind && t?.closest("a, button, [role=button], label, summary");
      setMode(kind || (interactive ? "link" : ""), kind ? text : "");
      if (!kind) gsap.to(ringEl, { scale: interactive ? 1.5 : 1, duration: 0.4, ease: "expo.out" });
    };
    const leave = () => {
      shown = false;
      gsap.to([dotEl, ringEl], { autoAlpha: 0, duration: 0.2 });
    };
    const down = () => gsap.to(ringEl, { scale: "-=0.2", duration: 0.15 });
    const up = () => gsap.to(ringEl, { scale: mode ? 2.45 : 1, duration: 0.3 });

    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerover", over, { passive: true });
    document.addEventListener("pointerleave", leave);
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    return () => {
      root.classList.remove("has-cursor");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerover", over);
      document.removeEventListener("pointerleave", leave);
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
    };
    });
  }, [on]);

  if (!on) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[70]">
      <div ref={dot} className="invisible absolute top-0 left-0 -mt-[3px] -ml-[3px] size-1.5 rounded-full bg-text opacity-0" />
      <div
        ref={ring}
        className="invisible absolute top-0 left-0 -mt-[18px] -ml-[18px] flex size-9 items-center justify-center rounded-full border border-muted/70 opacity-0 data-[mode=book]:border-accent data-[mode=book]:bg-accent/10 data-[mode=drag]:border-text data-[mode=view]:border-text data-[mode=view]:bg-base/20 data-[mode=view]:backdrop-blur-[1px]"
      >
        <span ref={label} className="label invisible scale-[0.41] text-[0.6875rem] whitespace-nowrap text-text opacity-0" />
      </div>
    </div>
  );
}
