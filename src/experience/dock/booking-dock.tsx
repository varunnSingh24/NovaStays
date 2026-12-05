"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GuestStepper, RangeCalendar, type Range } from "@/ui/range-calendar";
import { Button } from "@/ui/primitives";
import { useExperience } from "../core/experience";

/** Pages where the dock steps aside (property pages have their own booking card). */
import { DOCK_HIDDEN as HIDDEN } from "./routes";

/** Close to the spring the dock used before (stiff, no overshoot), as a curve the browser runs itself. */
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const MORPH_MS = 460;

type Phase = "pill" | "opening" | "open" | "closing";

/**
 * The persistent "Check availability" pill. Appears once the visitor has
 * scrolled past the opening (homepage) or a little way down (other pages), and
 * morphs into a dates + guests panel. One tap from anywhere.
 *
 * The morph uses the browser's own animation engine (Web Animations): the panel
 * is drawn at full size and its clip shrinks to the pill's outline and back.
 * No animation library ships for it.
 */
export function BookingDock({ maxGuests }: { maxGuests: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const { tier } = useExperience();
  const [pillMounted, setPillMounted] = useState(false);
  const [phase, setPhase] = useState<Phase>("pill");
  const [range, setRange] = useState<Range>({ from: null, to: null });
  const [guests, setGuests] = useState(2);
  const [narrow, setNarrow] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pillRect = useRef<DOMRect | null>(null);
  const shown = useRef(false); // whether the pill should be on screen (kept across pages)
  const quietEnter = useRef(false); // the pill coming back after the panel closes doesn't rise in again
  const hidden = HIDDEN.test(pathname);
  const panelShown = phase !== "pill";
  const still = () => tier === "static" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Show after the opening chapter (or 40% of a screen elsewhere). The pill rises in
  // when it appears and sinks away (then unmounts) when the visitor scrolls back up.
  useEffect(() => {
    let leaving: Animation | null = null;
    const check = () => {
      const arrival = document.getElementById("arrival");
      const threshold = arrival ? arrival.offsetTop + arrival.offsetHeight * 0.85 : window.innerHeight * 0.4;
      const want = window.scrollY > threshold - window.innerHeight * 0.5;
      if (want === shown.current) return;
      shown.current = want;
      leaving?.cancel();
      leaving = null;
      const el = trigger.current;
      if (want || !el || still()) return setPillMounted(want);
      leaving = el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(24px)" }], { duration: 260, easing: "ease-in", fill: "forwards" });
      leaving.onfinish = () => setPillMounted(false);
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    const mq = window.matchMedia("(max-width: 767px)");
    const n = () => setNarrow(mq.matches);
    n();
    mq.addEventListener("change", n);
    return () => {
      leaving?.cancel();
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
      mq.removeEventListener("change", n);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useLayoutEffect(() => {
    const el = trigger.current;
    if (!pillMounted || phase !== "pill" || !el || el.dataset.entered) return;
    el.dataset.entered = "1";
    if (quietEnter.current || still()) return void (quietEnter.current = false);
    el.animate([{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }], { duration: 520, easing: EASE });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pillMounted, phase]);

  // Pill → panel: clip the full panel down to the pill's outline, then let it go.
  useLayoutEffect(() => {
    if (phase !== "opening") return;
    const el = panel.current;
    if (!el) return;
    const done = () => setPhase("open");
    if (still() || !pillRect.current) return done();
    const from = clipFor(el.getBoundingClientRect(), pillRect.current);
    const morph = el.animate([{ clipPath: from }, { clipPath: "inset(0 0 0 0 round 2px)" }], { duration: MORPH_MS, easing: EASE });
    content.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 120, easing: "ease-out", fill: "backwards" });
    scrim.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MORPH_MS, easing: EASE });
    morph.onfinish = done;
    return () => morph.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Panel → pill: the same clip in reverse, then the pill takes its place.
  useEffect(() => {
    if (phase !== "closing") return;
    const el = panel.current;
    const done = () => {
      quietEnter.current = true;
      setPhase("pill");
    };
    if (!el || still() || !pillRect.current) return done();
    content.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 100, fill: "forwards" });
    scrim.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: "forwards" });
    const to = clipFor(el.getBoundingClientRect(), pillRect.current);
    const morph = el.animate([{ clipPath: "inset(0 0 0 0 round 2px)" }, { clipPath: to }], { duration: 380, easing: EASE, fill: "forwards" });
    morph.onfinish = done;
    return () => morph.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const openPanel = () => {
    pillRect.current = trigger.current?.getBoundingClientRect() ?? null;
    setPhase("opening");
  };
  const closePanel = () => setPhase((p) => (p === "open" || p === "opening" ? "closing" : p));

  // Esc closes and focus returns to the pill. Focus moves into the panel on open.
  useEffect(() => {
    if (!panelShown) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && closePanel();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [panelShown]);
  useEffect(() => {
    if (phase === "opening")
      requestAnimationFrame(() => {
        // The calendar's current date first (the month arrows before it can be disabled).
        const p = panel.current;
        (p?.querySelector<HTMLElement>("[data-date][tabindex='0']") ?? p?.querySelector<HTMLElement>("button:not(:disabled)"))?.focus();
      });
    if (phase === "pill" && pillRect.current) {
      pillRect.current = null;
      trigger.current?.focus();
    }
  }, [phase]);

  if (hidden) return null;
  const ready = range.from && range.to;

  return (
    <>
      {panelShown ? <div ref={scrim} className="fixed inset-0 z-40 bg-base/50 backdrop-blur-[2px]" onClick={closePanel} /> : null}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-[var(--spacing-margin)] pb-[max(1rem,env(safe-area-inset-bottom))]">
        {panelShown ? (
          <div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label="Check availability"
            className="pointer-events-auto w-full max-w-3xl border border-base-line bg-base-raised p-6 md:p-8"
            style={{ borderRadius: 2 }}
          >
            <div ref={content} className="flex flex-col gap-6">
              <RangeCalendar value={range} onChange={setRange} months={narrow ? 1 : 2} />
              <div className="flex flex-col gap-5 border-t border-base-line pt-5 sm:flex-row sm:items-center sm:justify-between">
                <GuestStepper value={guests} onChange={setGuests} max={maxGuests} />
                <div className="flex items-center gap-6">
                  <Button variant="quiet" onClick={closePanel}>
                    Close
                  </Button>
                  <Button
                    variant="accent"
                    disabled={!ready}
                    data-cursor="book"
                    onClick={() => {
                      setPhase("pill");
                      router.push(`/stay?from=${range.from}&to=${range.to}&guests=${guests}`);
                    }}
                  >
                    See residences
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : pillMounted ? (
          <button
            ref={trigger}
            onClick={openPanel}
            aria-haspopup="dialog"
            className="label pointer-events-auto flex min-h-12 items-center gap-3 border border-accent/70 bg-base/85 px-6 text-text backdrop-blur-sm hover:border-accent"
            style={{ borderRadius: 999 }}
          >
            <span aria-hidden className="size-1.5 rounded-full bg-accent" />
            Check availability
          </button>
        ) : null}
      </div>
    </>
  );
}

/** A clip-path inset that cuts the panel's box down to the pill's box, with the pill's round ends. */
function clipFor(box: DOMRect, pill: DOMRect) {
  const top = Math.max(0, pill.top - box.top);
  const left = Math.max(0, pill.left - box.left);
  const right = Math.max(0, box.right - pill.right);
  const bottom = Math.max(0, box.bottom - pill.bottom);
  return `inset(${top}px ${right}px ${bottom}px ${left}px round ${pill.height / 2}px)`;
}
