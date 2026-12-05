"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { HomePhoto } from "@/features/homepage/data";
import { formatDate } from "@/lib/dates";
import { NovaImage } from "@/ui/nova-image";
import { Button, SectionLabel, cx } from "@/ui/primitives";
import { GuestStepper, RangeCalendar, type Range } from "@/ui/range-calendar";
import { entrances } from "../core/entrances";
import { useChapterMotion } from "../core/use-motion";

const WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/**
 * 09 — Reserve. A full-screen invitation. The search is written as a sentence,
 * "Stay from [date] to [date], for [two]", where each bracketed word opens an
 * inline picker. It's a real form underneath: every control is labelled.
 */
export function Reserve({ index, line, background, maxGuests }: { index: number; line: string | null; background: HomePhoto | null; maxGuests: number }) {
  const root = useRef<HTMLElement>(null);
  const router = useRouter();
  const [range, setRange] = useState<Range>({ from: null, to: null });
  const [guests, setGuests] = useState(2);
  const [open, setOpen] = useState<"dates" | "guests" | null>(null);
  const pop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !pop.current?.contains(e.target as Node) && !(e.target as Element).closest("[data-picker]")) setOpen(null);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);

  useChapterMotion(root, ({ gsap }) => {
    gsap.from("[data-word]", {
      yPercent: 100, opacity: 0, duration: 1.2, stagger: 0.035, ease: "expo.out",
      scrollTrigger: { trigger: "[data-sentence]", start: "top 80%" },
    });
    gsap.fromTo("[data-bg] img", { scale: 1.08 }, { scale: 1, ease: "none", scrollTrigger: { trigger: root.current, start: "top bottom", end: "bottom bottom", scrub: true } });
    entrances(gsap);
  });

  const word = (text: string, key: string) => (
    <span key={key} className="inline-block overflow-hidden align-bottom">
      <span data-word className="inline-block">
        {text}
      </span>
    </span>
  );
  const pick = (which: "dates" | "guests", text: string, label: string) => (
    <span className="inline-block overflow-hidden align-bottom">
      <button
        type="button"
        data-word
        data-picker
        aria-label={label}
        aria-expanded={open === which}
        onClick={() => setOpen(open === which ? null : which)}
        className="inline-block border-b border-accent text-accent transition-colors hover:text-accent-deep"
      >
        {text}
      </button>
    </span>
  );

  return (
    <section ref={root} id="reserve" aria-labelledby="reserve-title" className={cx("relative flex flex-col justify-center overflow-hidden py-[var(--spacing-section)]", background ? "min-h-[100svh]" : "min-h-[70svh] glow-accent")}>
      {background ? (
        <div data-bg aria-hidden className="absolute inset-0 opacity-40">
          <NovaImage photo={background} sizes="100vw" className="h-full w-full" />
          <div className="absolute inset-0 bg-gradient-to-b from-base via-base/40 to-base" />
        </div>
      ) : null}

      <form
        className="grid-12 relative gap-y-12"
        onSubmit={(e) => {
          e.preventDefault();
          if (range.from && range.to) router.push(`/stay?from=${range.from}&to=${range.to}&guests=${guests}`);
          else setOpen("dates");
        }}
      >
        <SectionLabel index={index} className="col-span-12">
          Reserve
        </SectionLabel>
        {line ? (
          <h2 id="reserve-title" className="display col-span-12 text-display-xl md:col-span-10">
            {line}
          </h2>
        ) : (
          <h2 id="reserve-title" className="sr-only">
            Reserve
          </h2>
        )}
        <p data-sentence className="display relative col-span-12 text-display-md leading-[1.25] md:col-span-10">
          {word("Stay", "a")} {word("from", "b")}{" "}
          {/* Accessible names start with the visible word (WCAG 2.5.3), then say what the button does. */}
          {pick("dates", range.from ? formatDate(range.from) : "a date", range.from ? `${formatDate(range.from)}: check-in, ${formatDate(range.from, "long")}. Change dates` : "a date: choose dates")}{" "}
          {word("to", "c")}{" "}
          {pick("dates", range.to ? formatDate(range.to) : "another", range.to ? `${formatDate(range.to)}: check-out, ${formatDate(range.to, "long")}. Change dates` : "another: choose check-out")}
          {word(",", "d")} {word("for", "e")}{" "}
          {pick("guests", WORDS[guests - 1] ?? String(guests), `${WORDS[guests - 1] ?? guests}: ${guests} guest${guests === 1 ? "" : "s"}. Change`)}
          {word(".", "f")}
        </p>

        <div ref={pop} className={cx("col-span-12 md:col-span-8", !open && "hidden")}>
          <div className="border border-base-line bg-base-raised p-6" role="dialog" aria-label={open === "guests" ? "Guests" : "Dates"}>
            {open === "dates" ? (
              <RangeCalendar
                value={range}
                onChange={(r) => {
                  setRange(r);
                  if (r.from && r.to) setOpen(null); // both dates chosen: done
                }}
              />
            ) : null}
            {open === "guests" ? <GuestStepper value={guests} onChange={setGuests} max={maxGuests} /> : null}
          </div>
        </div>

        <div className="col-span-12">
          <Button type="submit" variant="accent" data-cursor="book">
            {range.from && range.to ? "See what's free" : "Choose your dates"}
          </Button>
        </div>
      </form>
    </section>
  );
}
