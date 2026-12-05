import type { Metadata } from "next";
import { draftMode } from "next/headers";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense, ViewTransition } from "react";
import { getPublicContact } from "@/features/site/data";
import { UNIT_TYPE_LABEL } from "@/features/units/labels";
import { getOtherResidences, getPreviewResidence, getPublicResidence, resolveSlugRedirect, type RefundRule, type ResidenceView } from "@/features/units/public";
import { BookingCard } from "@/experience/residence/booking-card";
import { GalleryProvider, GalleryTrigger, type GalleryPhoto } from "@/experience/residence/gallery";
import { MiniMap } from "@/experience/residence/mini-map";
import { OtherResidences } from "@/experience/residence/other-residences";
import { HeroMotion } from "@/experience/residence/hero-motion";
import { PageTint, Reveal } from "@/experience/residence/reveal";
import { NovaImage } from "@/ui/nova-image";
import { Hairline, Rise, SectionLabel, cx } from "@/ui/primitives";
import { RichText } from "@/ui/rich-text";
import { businessFacts, JsonLd, residenceJsonLd } from "@/features/seo/jsonld";
import { clock } from "@/lib/dates";

type Props = { params: Promise<{ slug: string }> };

async function load(slug: string) {
  const { isEnabled } = await draftMode();
  const unit = isEnabled ? await getPreviewResidence(slug) : await getPublicResidence(slug);
  return { unit, preview: isEnabled };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { unit } = await load(slug);
  if (!unit) return {};
  return {
    title: unit.seoTitle ?? unit.name,
    description: unit.seoDescription ?? unit.tagline ?? undefined,
    robots: unit.status === "PUBLISHED" ? undefined : { index: false },
    alternates: { canonical: `/residences/${unit.slug}` },
  };
}

// The lookup happens before any HTML is sent, so a missing property is a real
// 404 and a renamed one a real 308 redirect (a streamed page can't change its
// status). The lookup is a cache hit, so blocking costs nothing.
export const instant = false;

export default async function ResidencePage({ params }: Props) {
  const { slug } = await params;
  const { unit, preview } = await load(slug);
  if (!unit) {
    const to = await resolveSlugRedirect(slug);
    if (to && to !== slug) permanentRedirect(`/residences/${to}`);
    notFound();
  }
  const [others, contact, business] = await Promise.all([getOtherResidences(unit.id), getPublicContact(), businessFacts()]);
  return (
    <>
      {!preview && unit.status === "PUBLISHED" ? <JsonLd data={residenceJsonLd(unit, business)} /> : null}
      <Residence u={unit} preview={preview} others={others} contact={contact} />
    </>
  );
}

// ── helpers ──────────────────────────────────────────────────────────────────

const span = (h: number) => (h % 24 === 0 && h >= 72 ? `${h / 24} days` : `${h} hours`);

/** The refund ladder in plain words, from the earliest cancellation to the latest. */
function refundLadder(rules: RefundRule[]) {
  return rules.map((r, i) => {
    const upper = rules[i - 1]?.minHoursBeforeCheckIn;
    const when =
      i === 0 && r.minHoursBeforeCheckIn > 0
        ? `${span(r.minHoursBeforeCheckIn)} or more before check-in`
        : r.minHoursBeforeCheckIn === 0
          ? upper
            ? `Less than ${span(upper)} before check-in`
            : "Any time before check-in"
          : `Between ${span(upper!)} and ${span(r.minHoursBeforeCheckIn)} before`;
    const what = r.refundPercent === 100 ? "Full refund" : r.refundPercent === 0 ? "No refund" : `${r.refundPercent}% refund`;
    return { when, what };
  });
}

function NeedsInfo({ show }: { show: boolean }) {
  return show ? <span className="label ml-2 align-middle text-[0.625rem] text-accent">Needs info</span> : null;
}

// ── page ─────────────────────────────────────────────────────────────────────

function Residence({ u, preview, others, contact }: { u: ResidenceView; preview: boolean; others: Awaited<ReturnType<typeof getOtherResidences>>; contact: Awaited<ReturnType<typeof getPublicContact>> }) {
  /** Public page: a "Needs info" field is left out. Preview: shown, marked. */
  const flagged = (f: string) => u.placeholderFields.includes(f);
  const known = (f: string) => preview || !flagged(f);

  const cover = u.photos.find((p) => p.isCover) ?? u.photos[0] ?? null;
  const rest = u.photos.filter((p) => p !== cover);
  const rooms = [...Map.groupBy(rest, (p) => p.roomLabel ?? "").entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : 0));
  // Gallery order = page order: the cover, then room by room.
  const gallery: GalleryPhoto[] = [...(cover ? [cover] : []), ...rooms.flatMap(([, ps]) => ps)];
  const at = (id: string) => gallery.findIndex((g) => g.id === id);

  const facts = [
    `${u.maxGuests} guest${u.maxGuests > 1 ? "s" : ""}`,
    `${u.bedrooms} bedroom${u.bedrooms === 1 ? "" : "s"}`,
    `${u.beds} bed${u.beds > 1 ? "s" : ""}`,
    `${u.bathrooms} bath${u.bathrooms === 1 ? "" : "s"}`,
    known("areaSqft") && u.areaSqft ? `${u.areaSqft.toLocaleString("en-IN")} sq ft` : null,
    known("view") && u.view ? u.view : null,
  ].filter((f): f is string => Boolean(f));

  const amenityGroups = [...Map.groupBy(u.amenityList, (a) => a.group || "More").entries()];
  const ladder = refundLadder(u.cancellationRules);
  const checkIn = clock(u.checkInFrom);
  const checkOut = clock(u.checkOutBy);
  const hasLocation = known("location") && u.lat != null && u.lng != null && u.places.length > 0;
  let section = 0;

  return (
    <GalleryProvider photos={gallery}>
      <PageTint colour={cover?.dominantColor ?? null} />
      <main className="pb-32 lg:pb-[var(--spacing-section)]">
        {/* How far down the page you are (CSS only, motion tiers). */}
        <div aria-hidden className="scroll-progress" />
        {preview ? (
          <div className="label sticky top-0 z-50 flex items-center justify-between gap-4 bg-accent px-[var(--spacing-margin)] py-2 text-base-raised">
            <span>Preview · {u.status.toLowerCase()} · unpublished changes included</span>
            <a href="/api/preview/exit" className="underline underline-offset-4">
              Exit preview
            </a>
          </div>
        ) : null}

        {/* Hero. The same photo the Collection showed morphs into this frame (view transition). */}
        <HeroMotion labelledBy="residence-name" className="relative flex h-[100svh] min-h-[34rem] flex-col justify-end overflow-hidden" style={{ backgroundColor: cover?.dominantColor ?? undefined }}>
          {cover ? (
            <ViewTransition name={`residence-${u.id}`} share="residence-morph" default="none">
              <div className="absolute inset-0 overflow-hidden">
                <div data-hero-photo className="h-full w-full">
                  <NovaImage photo={cover} sizes="100vw" priority className="h-full w-full" />
                </div>
              </div>
            </ViewTransition>
          ) : null}
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-base via-base/35 to-base/10" />
          <div data-hero-words className="grid-12 relative gap-y-6 pb-[max(2.5rem,6svh)]">
            <p data-hero-kicker className="label col-span-12 flex items-center gap-4 text-text/80">
              <span className="tabular">{String(u.number).padStart(2, "0")}</span>
              <span data-hero-rule className="h-px w-10 bg-text/40" aria-hidden />
              <span>{UNIT_TYPE_LABEL[u.type]}</span>
            </p>
            <h1 id="residence-name" className="display col-span-12 text-[clamp(3.25rem,11vw,11rem)] leading-[0.86] tracking-[-0.03em]">
              <span className="block overflow-hidden pb-[0.06em]">
                <span data-hero-name className="block">
                  {u.name}
                </span>
              </span>
            </h1>
            <div className="relative col-span-12 flex flex-wrap items-end justify-between gap-6 pt-5">
              <span data-hero-line aria-hidden className="absolute inset-x-0 top-0 h-px bg-text/20" />
              <ul data-hero-facts className="label tabular flex flex-wrap gap-x-6 gap-y-2 text-text/85" aria-label="Key facts">
                {facts.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              {gallery.length ? (
                <span data-hero-more>
                  <GalleryTrigger index={0} className="label w-auto text-text underline-offset-[6px] hover:underline">
                    All photos · {gallery.length}
                  </GalleryTrigger>
                </span>
              ) : null}
            </div>
          </div>
        </HeroMotion>

        <div className="grid-12 gap-y-16 pt-[var(--spacing-section)]">
          <Reveal className="col-span-12 flex flex-col gap-[var(--spacing-section)] lg:col-span-7">
            {/* Introduction */}
            {(known("tagline") && u.tagline) || (known("story") && u.story) || (known("signatureFeature") && u.signatureFeature) ? (
              <section aria-labelledby="about-title" className="flex flex-col gap-8">
                <SectionLabel as="h2" id="about-title" index={++section}>The residence</SectionLabel>
                {known("tagline") && u.tagline ? (
                  <p data-reveal="rise" className="display text-display-md text-text">
                    {u.tagline}
                    <NeedsInfo show={preview && flagged("tagline")} />
                  </p>
                ) : null}
                {known("story") && u.story ? (
                  <div data-reveal="rise">
                    <RichText doc={u.story} className="prose-body flex flex-col gap-4 text-body-lg text-muted" />
                  </div>
                ) : null}
                {known("signatureFeature") && u.signatureFeature ? (
                  <p data-reveal="rise" className="border-l border-accent pl-5 text-text">
                    <span className="label mb-1 block text-accent">Signature</span>
                    {u.signatureFeature}
                  </p>
                ) : null}
              </section>
            ) : null}

            {/* Room by room. Three layouts in rotation so no two rooms read alike. */}
            {rooms.map(([room, photos], ri) => (
              <section key={room || "more"} aria-label={room || "More photos"} className="flex flex-col gap-6">
                <SectionLabel as="h2" index={++section}>{room || "More"}</SectionLabel>
                <RoomLayout variant={ri % 3} photos={photos} room={room} at={at} name={u.name} />
              </section>
            ))}

            {/* Amenities: words, not icons. */}
            {u.amenityList.length ? (
              <section aria-labelledby="amenities-title" className="flex flex-col gap-8">
                <SectionLabel as="h2" id="amenities-title" index={++section}>Amenities</SectionLabel>
                <div className="grid gap-x-10 gap-y-10 sm:grid-cols-2">
                  {amenityGroups.map(([group, items]) => (
                    <div key={group} className="flex flex-col gap-3">
                      <h3 className="label text-muted">{group}</h3>
                      <ul data-reveal="rows" className="flex flex-col gap-1">
                        {items.map((a) => (
                          <li key={a.name} className="display text-2xl leading-snug">
                            {a.name}
                            {a.note ? <span className="block font-sans text-small text-muted">{a.note}</span> : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Practical things. */}
            {checkIn || checkOut || (known("houseRules") && u.houseRules.length) || ladder.length ? (
              <section aria-labelledby="stay-title" className="flex flex-col gap-10">
                <SectionLabel as="h2" id="stay-title" index={++section}>Your stay</SectionLabel>
                {checkIn || checkOut ? (
                  <dl data-reveal="rows" className="grid grid-cols-2 gap-6 border-y border-base-line py-6">
                    {checkIn ? (
                      <div>
                        <dt className="label text-muted">Check-in</dt>
                        <dd className="display text-3xl">from {checkIn}</dd>
                      </div>
                    ) : null}
                    {checkOut ? (
                      <div>
                        <dt className="label text-muted">Check-out</dt>
                        <dd className="display text-3xl">by {checkOut}</dd>
                      </div>
                    ) : null}
                  </dl>
                ) : null}

                {known("houseRules") && u.houseRules.length ? (
                  <div className="flex flex-col gap-4">
                    <h3 className="label text-muted">
                      House rules
                      <NeedsInfo show={preview && flagged("houseRules")} />
                    </h3>
                    <dl data-reveal="rows" className="flex flex-col gap-5">
                      {u.houseRules.map((r) => (
                        <div key={r.title}>
                          <dt className="text-text">{r.title}</dt>
                          <dd className="text-muted">{r.body}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ) : null}

                {ladder.length ? (
                  <div className="flex flex-col gap-4">
                    <h3 className="label text-muted">Cancellation</h3>
                    {u.cancellationSummary ? <p className="text-text">{u.cancellationSummary}</p> : null}
                    <ol data-reveal="rows" className="flex flex-col">
                      {ladder.map((l) => (
                        <li key={l.when} className="flex items-baseline justify-between gap-6 border-b border-base-line py-3">
                          <span className="text-muted">{l.when}</span>
                          <span className="label shrink-0 text-text">{l.what}</span>
                        </li>
                      ))}
                    </ol>
                    {!u.cancellationRefundsFees ? <p className="text-small text-muted">The cleaning fee isn&rsquo;t refunded.</p> : null}
                  </div>
                ) : null}
              </section>
            ) : null}

            {/* Location: nearby places, never the exact address before booking. */}
            {hasLocation ? (
              <section aria-labelledby="location-title" className="flex flex-col gap-8">
                <SectionLabel as="h2" id="location-title" index={++section}>Around the residence</SectionLabel>
                <MiniMap centre={{ lat: u.lat!, lng: u.lng! }} places={u.places} />
                <p className="text-small text-muted">The exact address is shared once you&rsquo;ve booked.</p>
              </section>
            ) : null}
          </Reveal>

          {/* The booking card reads ?from=&to=&guests= on the client, so it renders inside Suspense. */}
          <div className="col-span-12 lg:col-span-4 lg:col-start-9">
            <Suspense fallback={<div className="hidden h-[32rem] border border-base-line lg:block" aria-hidden />}>
              <BookingCard slug={u.slug} name={u.name} maxGuests={u.maxGuests} minNights={u.minNights} fromNightlyPaise={u.fromNightlyPaise} contact={contact} />
            </Suspense>
          </div>
        </div>

        {others.length ? (
          <section aria-labelledby="others-title" className="pt-[var(--spacing-section)]">
            <Reveal className="flex flex-col gap-10">
              <Hairline className="mx-[var(--spacing-margin)]" />
              <div className="grid-12">
                <h2 id="others-title" className="display col-span-12 text-display-lg">
                  <Rise>Other residences</Rise>
                </h2>
              </div>
              <OtherResidences items={others} />
            </Reveal>
          </section>
        ) : null}
      </main>
    </GalleryProvider>
  );
}

type RoomPhoto = ResidenceView["photos"][number];

/** One room's photos in one of three art-directed layouts. Every photo opens the gallery. */
function RoomLayout({ variant, photos, room, at, name }: { variant: number; photos: RoomPhoto[]; room: string; at: (id: string) => number; name: string }) {
  const label = (p: RoomPhoto) => `Open photo${p.altText ? `: ${p.altText}` : room ? `: ${room}` : ""}`;
  const fig = (p: RoomPhoto, opts: { aspect: string; reveal: "wipe" | "mask"; sizes: string; className?: string }) => (
    <figure key={p.id} className={cx("flex flex-col gap-3", opts.className)}>
      <GalleryTrigger index={at(p.id)} label={label(p)}>
        <div data-reveal={opts.reveal} className={cx("relative overflow-hidden", opts.aspect)} style={{ backgroundColor: p.dominantColor ?? undefined }}>
          <NovaImage photo={p} sizes={opts.sizes} alt={p.altText ?? `${room || "Photo"}, ${name}`} className="h-full w-full transition-transform duration-[1.4s] ease-[var(--ease-expo-out)] hover:scale-[1.02]" />
        </div>
      </GalleryTrigger>
      {p.caption ? <figcaption className="text-small text-muted">{p.caption}</figcaption> : null}
    </figure>
  );
  const [first, second, ...more] = photos;
  const pairs = (list: RoomPhoto[], startOffset: boolean) => (
    <div className="grid grid-cols-2 gap-[var(--spacing-gutter)]">
      {list.map((p, i) => fig(p, { aspect: i % 3 === 2 ? "aspect-[4/5]" : "aspect-[3/4]", reveal: "mask", sizes: "(min-width: 1024px) 29vw, 50vw", className: (i % 2 === 1) === startOffset ? "mt-16 md:mt-24" : undefined }))}
    </div>
  );

  if (variant === 0)
    // Wide, bleeding to the left edge, then an offset pair.
    return (
      <div className="flex flex-col gap-[var(--spacing-gutter)]">
        {fig(first, { aspect: "aspect-[16/10]", reveal: "wipe", sizes: "(min-width: 1024px) 64vw, 100vw", className: "-mx-[var(--spacing-margin)] lg:mr-0" })}
        {second ? pairs([second, ...more], true) : null}
      </div>
    );
  if (variant === 1)
    // Tall against wide.
    return (
      <div className="flex flex-col gap-[var(--spacing-gutter)]">
        <div className="grid grid-cols-12 items-end gap-[var(--spacing-gutter)]">
          {fig(first, { aspect: "aspect-[4/5]", reveal: "mask", sizes: "(min-width: 1024px) 24vw, 42vw", className: "col-span-5" })}
          {second ? fig(second, { aspect: "aspect-[4/3]", reveal: "wipe", sizes: "(min-width: 1024px) 34vw, 58vw", className: "col-span-7 mb-12" }) : null}
        </div>
        {more.length ? pairs(more, false) : null}
      </div>
    );
  // Inset, with the rest staggered.
  return (
    <div className="flex flex-col gap-[var(--spacing-gutter)]">
      {fig(first, { aspect: "aspect-[3/2]", reveal: "mask", sizes: "(min-width: 1024px) 52vw, 90vw", className: "md:ml-[16%]" })}
      {second ? pairs([second, ...more], false) : null}
    </div>
  );
}
