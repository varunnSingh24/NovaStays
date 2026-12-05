"use client";

import { useRef } from "react";
import { SectionLabel } from "@/ui/primitives";
import { entrances } from "../core/entrances";
import { useChapterMotion } from "../core/use-motion";

/**
 * How booking works. Every line here describes what the site actually does
 * (pricing, holds, payment, cancellation, messages), so it's true for any
 * property and needs no editing. Business facts stay in Settings.
 */
export function BookingDirect({ index, holdMinutes }: { index: number; holdMinutes: number }) {
  const root = useRef<HTMLElement>(null);

  useChapterMotion(root, ({ gsap }) => {
    gsap.from("[data-title] > span > span", { yPercent: 105, duration: 1.3, stagger: 0.08, ease: "expo.out", scrollTrigger: { trigger: "[data-title]", start: "top 80%" } });
    gsap.from("[data-step]", { opacity: 0, y: 40, duration: 1.1, stagger: 0.1, ease: "expo.out", scrollTrigger: { trigger: "[data-steps]", start: "top 80%" } });
    gsap.from("[data-rule]", { scaleX: 0, transformOrigin: "0 50%", duration: 1.4, stagger: 0.1, ease: "expo.inOut", scrollTrigger: { trigger: "[data-steps]", start: "top 80%" } });
    entrances(gsap);
  });

  const steps = [
    { title: "The whole price, first", body: "Every line is shown before you pay: nights, cleaning, GST. Booked here, there is no booking-site fee on top." },
    { title: `Held for ${holdMinutes} minutes`, body: "Once you choose your dates they are yours while you check out. Nobody else can take them in that time." },
    { title: "Pay your way", body: "UPI, cards or netbanking, through Razorpay. Your tax invoice is in your account the moment you're confirmed." },
    { title: "Plans change", body: "Cancel online from your account. The refund follows the policy you booked under, which you see before you confirm." },
    { title: "Kept in the loop", body: "Confirmation by email and WhatsApp, and a reminder two days before you arrive, with your check-in details." },
  ];

  return (
    <section ref={root} id="booking-direct" aria-labelledby="promise-title" className="glow-accent relative overflow-hidden py-[var(--spacing-section)]">
      <div className="grid-12 relative">
        <SectionLabel index={index} className="col-span-12 md:col-span-3">
          Booking direct
        </SectionLabel>
        <h2 id="promise-title" data-title className="display col-span-12 mt-8 text-[clamp(2.25rem,5.5vw,4.75rem)] leading-[1.02] md:col-span-9 md:mt-0">
          <span className="block overflow-hidden pb-[0.08em]"><span className="block">Simple to book.</span></span>
          <span className="block overflow-hidden pb-[0.08em]"><span className="block text-accent">Nothing hidden.</span></span>
        </h2>

        <ol data-steps className="col-span-12 mt-16 grid gap-x-8 gap-y-12 sm:grid-cols-2 md:col-span-9 md:col-start-4 md:mt-24 lg:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} data-step className="relative pt-6">
              <span data-rule aria-hidden className="absolute inset-x-0 top-0 h-px bg-base-line" />
              <span aria-hidden className="display tabular block text-[2.5rem] leading-none text-accent/80">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-5 text-lg text-text">{s.title}</h3>
              <p className="mt-3 max-w-[34ch] text-[0.9375rem] leading-relaxed text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
