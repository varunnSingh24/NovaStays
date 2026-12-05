"use client";

import { useRef } from "react";
import { clock } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { SectionLabel } from "@/ui/primitives";
import { entrances } from "../core/entrances";
import { useChapterMotion } from "../core/use-motion";

type Stat = {
  key: string;
  /** What's shown, final value (the server-rendered page and screen readers get this). */
  value: string;
  label: string;
  /** Count up from 0 to this when it scrolls in (motion tiers only). */
  count?: { to: number; format: "int" | "inr" };
  prefix?: string;
  rupees?: boolean;
};

// Rupee figures are shown without the sign (it sits beside them, small), grouped the Indian way.
const format = (v: number, f: "int" | "inr") => (f === "inr" ? Math.round(v).toLocaleString("en-IN") : String(Math.round(v)));

/**
 * A band of plain numbers between the manifesto and the residences: how many,
 * how many guests, the lowest nightly rate and check-in time. Every number is
 * counted from the published residences and Settings, so it is never out of
 * date and nothing here needs writing. A number that isn't the same for every
 * residence (check-in) is left out rather than averaged.
 */
export function AtAGlance({
  index,
  title,
  residences,
  maxGuests,
  fromNightlyPaise,
  checkIn,
  names,
}: {
  index: number;
  title: string;
  residences: number;
  maxGuests: number;
  fromNightlyPaise: number | null;
  checkIn: string | null;
  names: string[];
}) {
  const root = useRef<HTMLElement>(null);

  const stats: Stat[] = [
    { key: "residences", value: String(residences), label: residences === 1 ? "residence" : "residences", count: { to: residences, format: "int" } },
    ...(maxGuests > 0 ? [{ key: "guests", value: String(maxGuests), prefix: "Up to", label: maxGuests === 1 ? "guest in a residence" : "guests in a residence", count: { to: maxGuests, format: "int" as const } }] : []),
    ...(fromNightlyPaise
      ? [{ key: "rate", value: formatINR(fromNightlyPaise), prefix: "From", label: "a night, before GST", rupees: true, count: { to: Math.round(fromNightlyPaise / 100), format: "inr" as const } }]
      : []),
    ...(checkIn ? [{ key: "checkin", value: clock(checkIn)!, label: "check-in" }] : []),
    { key: "fees", value: formatINR(0), label: "booking fees, booked here", rupees: true, count: { to: 0, format: "inr" } },
  ];

  useChapterMotion(root, ({ gsap }) => {
    const trigger = { trigger: "[data-stats]", start: "top 82%" };
    gsap.from("[data-stat]", { opacity: 0, y: 32, duration: 1.1, stagger: 0.09, ease: "expo.out", scrollTrigger: trigger });
    gsap.from("[data-stat-rule]", { scaleX: 0, transformOrigin: "0 50%", duration: 1.4, stagger: 0.09, ease: "expo.inOut", scrollTrigger: trigger });

    const counters = gsap.utils.toArray<HTMLElement>("[data-count]");
    for (const el of counters) {
      const to = Number(el.dataset.count);
      const f = el.dataset.format as "int" | "inr";
      if (!to) continue;
      // Rupee amounts tick in round hundreds, then land on the exact figure.
      const step = f === "inr" ? 100 : 1;
      const n = { v: 0 };
      el.textContent = format(0, f);
      gsap.to(n, {
        v: to,
        duration: f === "inr" ? 1.8 : 1.4,
        ease: "power3.out",
        scrollTrigger: trigger,
        onUpdate: () => {
          el.textContent = format(n.v >= to ? to : Math.round(n.v / step) * step, f);
        },
      });
    }
    entrances(gsap);
    // Whatever happens to the tweens, leave the real numbers showing.
    return () => counters.forEach((el) => (el.textContent = format(Number(el.dataset.count), el.dataset.format as "int" | "inr")));
  });

  return (
    <section ref={root} id="at-a-glance" aria-labelledby="glance-title" className="relative overflow-hidden border-y border-base-line py-[calc(var(--spacing-section)*0.6)]">
      <div className="grid-12">
        <SectionLabel index={index} as="h2" id="glance-title" className="col-span-12 md:col-span-3">
          {title}
        </SectionLabel>

        <dl data-stats className="col-span-12 mt-10 grid grid-cols-2 gap-x-6 gap-y-9 sm:grid-cols-3 md:col-span-9 md:mt-0 lg:grid-cols-5">
          {stats.map((s, i) => (
            // An odd one out on a phone takes the full row rather than leaving a hole.
            <div key={s.key} data-stat className={`relative flex flex-col pt-5 ${i === stats.length - 1 && stats.length % 2 ? "max-sm:col-span-2" : ""}`}>
              <span data-stat-rule aria-hidden className="absolute inset-x-0 top-0 h-px bg-base-line" />
              <dt className="order-2 mt-3 max-w-[22ch] text-[0.875rem] leading-snug text-muted">{s.label}</dt>
              <dd className="order-1">
                {/* Every figure keeps the small line above it (empty if unused) so they all sit on one baseline. */}
                <span className="label block min-h-[1.5em] text-muted">{s.prefix ? `${s.prefix}\u00a0` : "\u00a0"}</span>
                <span className="display tabular mt-1 flex items-start whitespace-nowrap text-[clamp(2.25rem,4.4vw,3.75rem)] leading-none text-text">
                  <span className="sr-only">{s.value}</span>
                  {s.rupees ? <span aria-hidden className="mr-[0.08em] mt-[0.12em] font-sans text-[0.42em] font-light leading-none text-muted">₹</span> : null}
                  <span aria-hidden data-count={s.count?.to} data-format={s.count?.format}>
                    {s.rupees && s.count ? format(s.count.to, "inr") : s.value}
                  </span>
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {names.length > 1 ? (
        <div aria-hidden className="glance-marquee mt-[calc(var(--spacing-section)*0.45)] overflow-hidden">
          <div className="glance-track flex w-max">
            {[0, 1].map((copy) => (
              <ul key={copy} className={copy ? "glance-dup flex" : "flex"}>
                {names.concat(names).map((name, i) => (
                  <li key={i} className="display flex items-center whitespace-nowrap text-[clamp(1.75rem,3.6vw,3rem)] leading-none text-muted">
                    <span className="px-[0.6em]">{name}</span>
                    <span className="inline-block size-[0.18em] rounded-full bg-accent/70" />
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
