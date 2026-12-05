import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { findAvailable } from "@/features/booking/availability";
import { UNIT_TYPE_LABEL } from "@/features/units/labels";
import { formatINR } from "@/lib/money";
import { TransitionLink } from "@/experience/transitions/curtain";
import { formatDate, parseStay } from "@/lib/dates";
import { NovaImage } from "@/ui/nova-image";
import { SectionLabel } from "@/ui/primitives";
import { StaySearch } from "./stay-search";

export const metadata: Metadata = { title: "Check availability", robots: { index: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Results for a date search from the booking dock or the Reserve chapter. Never cached: availability is live. */
export default function StayPage({ searchParams }: Props) {
  return (
    <main className="flex min-h-[100svh] flex-col gap-16 pt-32 pb-[var(--spacing-section)]">
      <Suspense fallback={<div className="grid-12"><p className="label col-span-12 text-muted">Checking dates…</p></div>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Results({ searchParams }: Props) {
  await connection(); // "today" and live availability: always request-time
  const q = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const stay = parseStay(one(q.from), one(q.to));
  const guests = Math.min(20, Math.max(1, Number(one(q.guests)) || 2));

  if (!stay) {
    return (
      <section className="grid-12 gap-y-10">
        <SectionLabel index={1} className="col-span-12">Check availability</SectionLabel>
        <h1 className="display col-span-12 text-display-lg">When would you like to stay?</h1>
        <div className="col-span-12 md:col-span-8">
          <StaySearch guests={guests} />
        </div>
      </section>
    );
  }

  const units = await findAvailable({ ...stay, guests });
  return (
    <>
      <section className="grid-12 gap-y-6">
        <SectionLabel index={1} className="col-span-12">Your dates</SectionLabel>
        <h1 className="display col-span-12 text-display-lg">
          {formatDate(stay.from)} → {formatDate(stay.to)}
        </h1>
        <p className="label tabular col-span-12 text-muted">
          {stay.nights} night{stay.nights > 1 ? "s" : ""} · {guests} guest{guests > 1 ? "s" : ""} ·{" "}
          {units.length ? `${units.length} residence${units.length > 1 ? "s" : ""} free` : "none free"}
        </p>
      </section>
      {units.length ? (
        <ol className="grid-12 gap-y-16">
          {units.map((u, i) => (
            <li key={u.id} className={i % 3 === 0 ? "col-span-12 md:col-span-7" : "col-span-12 md:col-span-5 md:mt-24"}>
              <TransitionLink href={`/residences/${u.slug}?from=${stay.from}&to=${stay.to}&guests=${guests}`} label={u.name} data-cursor="view" className="group flex flex-col gap-4">
                <div className="aspect-[4/3] overflow-hidden" style={{ backgroundColor: u.photos[0]?.dominantColor ?? "var(--uns-base-raised)" }}>
                  {u.photos[0] ? <NovaImage photo={u.photos[0]} sizes="(min-width: 768px) 55vw, 100vw" className="h-full w-full transition-transform duration-[1.4s] group-hover:scale-[1.03]" /> : null}
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="display text-4xl">{u.name}</h2>
                  <p className="label tabular shrink-0 text-muted">From {formatINR(u.ratePlan!.baseNightlyPaise)} / night</p>
                </div>
                <p className="label text-muted/80">{[UNIT_TYPE_LABEL[u.type], `Up to ${u.maxGuests}`, u.view].filter(Boolean).join(" · ")}</p>
              </TransitionLink>
            </li>
          ))}
        </ol>
      ) : (
        <section className="grid-12 gap-y-8">
          <p className="prose-body col-span-12 text-muted md:col-span-6">
            Nothing is free for those exact dates{guests > 2 ? ` for ${guests} guests` : ""}. Try moving a night either side, or fewer guests.
          </p>
          <div className="col-span-12 md:col-span-8">
            <StaySearch guests={guests} initial={stay} />
          </div>
        </section>
      )}
    </>
  );
}
