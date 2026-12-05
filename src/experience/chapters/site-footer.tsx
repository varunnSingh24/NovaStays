"use client";

import Link from "next/link";
import { useRef } from "react";
import type { Homepage } from "@/features/homepage/data";
import { Hairline } from "@/ui/primitives";
import { useChapterMotion } from "../core/use-motion";
import { TAGLINE } from "@/lib/brand";

const WORDMARK = "Urban Nova";

/**
 * Footer: hairline columns of contact and policies, then a giant wordmark that
 * rises letter by letter as the page ends. Only details that exist are shown;
 * nothing is invented while Settings still need info.
 */
export function SiteFooter({ data }: { data: Homepage["footer"] }) {
  const root = useRef<HTMLElement>(null);

  useChapterMotion(root, ({ gsap }) => {
    gsap.from("[data-letter]", {
      yPercent: 105, duration: 1.3, stagger: 0.05, ease: "expo.out",
      scrollTrigger: { trigger: "[data-wordmark]", start: "top 92%" },
    });
    // The three columns fade up one after another.
    gsap.from("[data-col]", { opacity: 0, y: 28, duration: 1.1, stagger: 0.1, ease: "expo.out", scrollTrigger: { trigger: "[data-cols]", start: "top 88%", once: true } });
    gsap.from("[data-cols] > hr", { scaleX: 0, transformOrigin: "0 50%", duration: 1.4, ease: "expo.inOut", scrollTrigger: { trigger: "[data-cols]", start: "top 90%", once: true } });
  });

  const wa = data.whatsapp?.replace(/[^\d]/g, "");
  const social = Object.entries(data.social).filter(([, url]) => typeof url === "string" && /^https:\/\//.test(url));

  return (
    <footer ref={root} className="flex flex-col gap-16 overflow-hidden pt-[var(--spacing-section)]">
      <div data-cols className="grid-12 gap-y-10">
        <Hairline className="col-span-12" />
        <div data-col className="col-span-12 flex flex-col gap-3 md:col-span-4">
          <p className="label text-muted">Stay</p>
          <Link href="/stay" className="link-draw self-start text-text hover:text-accent">Check availability</Link>
          <Link href="/#collection" className="link-draw self-start text-text hover:text-accent">The residences</Link>
          <Link href="/account" className="link-draw self-start text-text hover:text-accent">Your stays</Link>
        </div>
        {/* Only once there's something to show: no empty "Contact" heading while Settings still need info. */}
        {data.address || data.phone || wa || data.email ? (
        <address data-col className="col-span-12 flex flex-col gap-3 not-italic md:col-span-4">
          <p className="label text-muted">Contact</p>
          {data.address ? <p className="text-muted">{data.address}</p> : null}
          {data.phone ? <a href={`tel:${data.phone.replace(/\s/g, "")}`} className="link-draw tabular self-start text-text hover:text-accent">{data.phone}</a> : null}
          {wa ? <a href={`https://wa.me/${wa}`} className="link-draw self-start text-text hover:text-accent" rel="noreferrer" target="_blank">WhatsApp</a> : null}
          {data.email ? <a href={`mailto:${data.email}`} className="link-draw self-start text-text hover:text-accent">{data.email}</a> : null}
        </address>
        ) : (
          <div aria-hidden className="hidden md:col-span-4 md:block" />
        )}
        <div data-col className="col-span-12 flex flex-col gap-3 md:col-span-4">
          <p className="label text-muted">Policies</p>
          {[["Terms", "/terms"], ["Privacy", "/privacy"], ["Cancellation & refunds", "/cancellation-refund"], ["House rules", "/house-rules"]].map(([l, h]) => (
            <Link key={h} href={h} className="link-draw self-start text-text hover:text-accent">{l}</Link>
          ))}
          {social.length ? (
            <p className="mt-2 flex gap-5">
              {social.map(([name, url]) => (
                <a key={name} href={url} rel="noreferrer" target="_blank" className="label text-muted hover:text-text">{name}</a>
              ))}
            </p>
          ) : null}
        </div>
        {data.note ? <p className="col-span-12 text-small text-muted md:col-span-6">{data.note}</p> : null}
      </div>

      {/* The logo at full width: spaced capitals rising letter by letter, STAYS between brass rules. */}
      <div data-wordmark className="flex flex-col items-center gap-[clamp(0.75rem,2vw,1.75rem)] px-2">
        <p className="display flex justify-center text-[clamp(2.4rem,10vw,12.5rem)] leading-[0.9] text-text uppercase">
          <span className="sr-only">{data.businessName}</span>
          {WORDMARK.split("").map((c, i) => (
            <span key={i} aria-hidden className="inline-block overflow-hidden pb-[0.04em]" style={{ marginRight: i < WORDMARK.length - 1 ? "0.22em" : 0 }}>
              <span data-letter className="inline-block">{c === " " ? "\u00a0" : c}</span>
            </span>
          ))}
        </p>
        <p aria-hidden className="flex items-center gap-[clamp(0.75rem,2vw,1.5rem)] text-[clamp(0.6rem,1.1vw,0.9rem)] font-medium tracking-[0.6em] text-text uppercase">
          <span className="h-px w-[clamp(2.5rem,8vw,7rem)] bg-accent" />
          <span className="mr-[-0.6em]">Stays</span>
          <span className="h-px w-[clamp(2.5rem,8vw,7rem)] bg-accent" />
        </p>
        <p className="display mt-[clamp(0.5rem,1.5vw,1.25rem)] text-center text-[clamp(1.05rem,1.8vw,1.5rem)] text-muted">{TAGLINE}</p>
      </div>
      <p className="label px-[var(--spacing-margin)] pb-6 text-center text-muted tabular">© {data.businessName}</p>
    </footer>
  );
}
