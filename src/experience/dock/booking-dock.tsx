"use client";

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GuestStepper, RangeCalendar, type Range } from "@/ui/range-calendar";
import { Button } from "@/ui/primitives";
import { useExperience } from "../core/experience";

/** Pages where the dock steps aside (property pages have their own booking card). */
const HIDDEN = /^\/(residences\/[^/]+|checkout|confirmed|account|admin)(\/|$)/;

/**
 * The persistent "Check availability" pill. Appears once the visitor has
 * scrolled past the opening (homepage) or a little way down (other pages), and
 * morphs into a dates + guests panel. One tap from anywhere.
 */
export function BookingDock({ maxGuests }: { maxGuests: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const { tier } = useExperience();
  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<Range>({ from: null, to: null });
  const [guests, setGuests] = useState(2);
  const [narrow, setNarrow] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const hidden = HIDDEN.test(pathname);

  // Show after the opening chapter (or 40% of a screen elsewhere).
  useEffect(() => {
    const check = () => {
      const arrival = document.getElementById("arrival");
      const threshold = arrival ? arrival.offsetTop + arrival.offsetHeight * 0.85 : window.innerHeight * 0.4;
      setVisible(window.scrollY > threshold - window.innerHeight * 0.5);
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    const mq = window.matchMedia("(max-width: 767px)");
    const n = () => setNarrow(mq.matches);
    n();
    mq.addEventListener("change", n);
    return () => {
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
      mq.removeEventListener("change", n);
    };
  }, [pathname]);

  // Esc closes and focus returns to the pill. Focus moves into the panel on open.
  useEffect(() => {
    if (!open) return;
    const returnTo = trigger.current; // the pill that opened the panel
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("[data-date][tabindex='0'], button")?.focus());
    return () => {
      window.removeEventListener("keydown", esc);
      returnTo?.focus();
    };
  }, [open]);

  if (hidden) return null;
  const ready = range.from && range.to;

  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 380, damping: 38, mass: 0.9 }}>
      <AnimatePresence>
        {open ? (
          <motion.div
            key="scrim"
            className="fixed inset-0 z-40 bg-ink/50 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
          />
        ) : null}
      </AnimatePresence>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-[var(--spacing-margin)] pb-[max(1rem,env(safe-area-inset-bottom))]">
        <AnimatePresence mode="popLayout">
          {open ? (
            <motion.div
              key="panel"
              ref={panel}
              layoutId="dock"
              role="dialog"
              aria-modal="true"
              aria-label="Check availability"
              className="pointer-events-auto w-full max-w-3xl border border-ink-line bg-ink-soft p-6 md:p-8"
              style={{ borderRadius: 2 }}
            >
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.12 } }} exit={{ opacity: 0, transition: { duration: 0.1 } }} className="flex flex-col gap-6">
                <RangeCalendar value={range} onChange={setRange} months={narrow ? 1 : 2} />
                <div className="flex flex-col gap-5 border-t border-ink-line pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <GuestStepper value={guests} onChange={setGuests} max={maxGuests} />
                  <div className="flex items-center gap-6">
                    <Button variant="quiet" onClick={() => setOpen(false)}>
                      Close
                    </Button>
                    <Button
                      variant="brass"
                      disabled={!ready}
                      data-cursor="book"
                      onClick={() => {
                        setOpen(false);
                        router.push(`/stay?from=${range.from}&to=${range.to}&guests=${guests}`);
                      }}
                    >
                      See residences
                    </Button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          ) : visible ? (
            <motion.button
              key="pill"
              ref={trigger}
              layoutId="dock"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              initial={tier === "static" ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              className="label pointer-events-auto flex min-h-12 items-center gap-3 border border-brass/70 bg-ink/85 px-6 text-bone backdrop-blur-sm hover:border-brass"
              style={{ borderRadius: 999 }}
            >
              <span aria-hidden className="size-1.5 rounded-full bg-brass" />
              Check availability
            </motion.button>
          ) : null}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
