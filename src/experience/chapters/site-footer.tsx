"use client";

import Link from "next/link";
import { useRef } from "react";
import type { Homepage } from "@/features/homepage/data";
import { Hairline } from "@/ui/primitives";
import { useChapterMotion } from "../core/use-motion";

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
  });

  const wa = data.whatsapp?.replace(/[^\d]/g, "");
  const social = Object.entries(data.social).filter(([, url]) => typeof url === "string" && /^https:\/\//.test(url));

  return (
    <footer ref={root} className="flex flex-col gap-16 overflow-hidden pt-[var(--spacing-section)]">
      <div className="grid-12 gap-y-10">
        <Hairline className="col-span-12" />
        <div className="col-span-12 flex flex-col gap-3 md:col-span-4">
          <p className="label text-stone">Stay</p>
          <Link href="/stay" className="text-bone hover:text-brass">Check availability</Link>
          <Link href="/#collection" className="text-bone hover:text-brass">The residences</Link>
          <Link href="/account" className="text-bone hover:text-brass">Your stays</Link>
        </div>
        <address className="col-span-12 flex flex-col gap-3 not-italic md:col-span-4">
          <p className="label text-stone">Contact</p>
          {data.address ? <p className="text-stone">{data.address}</p> : null}
          {data.phone ? <a href={`tel:${data.phone.replace(/\s/g, "")}`} className="tabular text-bone hover:text-brass">{data.phone}</a> : null}
          {wa ? <a href={`https://wa.me/${wa}`} className="text-bone hover:text-brass" rel="noreferrer" target="_blank">WhatsApp</a> : null}
          {data.email ? <a href={`mailto:${data.email}`} className="text-bone hover:text-brass">{data.email}</a> : null}
        </address>
        <div className="col-span-12 flex flex-col gap-3 md:col-span-4">
          <p className="label text-stone">Policies</p>
          {[["Terms", "/terms"], ["Privacy", "/privacy"], ["Cancellation & refunds", "/cancellation-refund"], ["House rules", "/house-rules"]].map(([l, h]) => (
            <Link key={h} href={h} className="text-bone hover:text-brass">{l}</Link>
          ))}
          {social.length ? (
            <p className="mt-2 flex gap-5">
              {social.map(([name, url]) => (
                <a key={name} href={url} rel="noreferrer" target="_blank" className="label text-stone hover:text-bone">{name}</a>
              ))}
            </p>
          ) : null}
        </div>
        {data.note ? <p className="col-span-12 text-small text-stone md:col-span-6">{data.note}</p> : null}
      </div>

      <p data-wordmark className="display -mb-[0.18em] flex justify-center px-2 text-[clamp(4rem,18.5vw,24rem)] leading-[0.82] tracking-[-0.04em] text-bone">
        <span className="sr-only">{data.businessName}</span>
        {WORDMARK.split("").map((c, i) => (
          <span key={i} aria-hidden className="inline-block overflow-hidden pb-[0.04em]">
            <span data-letter className="inline-block">{c === " " ? " " : c}</span>
          </span>
        ))}
      </p>
      <p className="label px-[var(--spacing-margin)] pb-6 text-center text-stone tabular">© {data.businessName}</p>
    </footer>
  );
}
