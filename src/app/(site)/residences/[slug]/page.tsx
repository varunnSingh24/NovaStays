import type { Metadata } from "next";
import { draftMode } from "next/headers";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { UNIT_TYPE_LABEL } from "@/features/units/editable";
import { formatINR } from "@/features/units/pricing";
import { getPreviewResidence, getPublicResidence, resolveSlugRedirect, type ResidenceView } from "@/features/units/public";
import { NovaImage } from "@/ui/nova-image";
import { Hairline, SectionLabel, Wordmark } from "@/ui/primitives";
import { RichText } from "@/ui/rich-text";

/**
 * Interim property page: real data, real photos, real caching and preview.
 * Phase 4 replaces the layout with the full design (shared-element hero,
 * booking card, gallery). The data layer underneath stays.
 */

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
  return <View unit={unit} preview={preview} />;
}

function View({ unit: u, preview }: { unit: ResidenceView; preview: boolean }) {
  const cover = u.photos.find((p) => p.isCover) ?? u.photos[0];
  const rest = u.photos.filter((p) => p !== cover);
  const facts = [
    `${u.maxGuests} guest${u.maxGuests > 1 ? "s" : ""}`,
    `${u.beds} bed${u.beds > 1 ? "s" : ""}`,
    `${u.bathrooms} bath${u.bathrooms === 1 ? "" : "s"}`,
    u.areaSqft ? `${u.areaSqft.toLocaleString("en-IN")} sq ft` : null,
    u.view,
  ].filter(Boolean);
  const byRoom = Map.groupBy(rest, (p) => p.roomLabel ?? "");

  return (
    <main className="pb-[var(--spacing-section)]">
      {preview ? (
        <div className="label sticky top-0 z-50 flex items-center justify-between gap-4 bg-brass px-[var(--spacing-margin)] py-2 text-ink">
          <span>Preview · {u.status.toLowerCase()} · unpublished changes included</span>
          <a href="/api/preview/exit" className="underline underline-offset-4">
            Exit preview
          </a>
        </div>
      ) : null}

      <header className="grid-12 items-baseline py-[var(--spacing-margin)]">
        <Link href="/" className="col-span-6" aria-label="Urban Nova Stays, home">
          <Wordmark size="sm" />
        </Link>
        <p className="label col-span-6 text-right text-stone">{UNIT_TYPE_LABEL[u.type]}</p>
      </header>

      {cover ? (
        <div className="relative h-[78svh] w-full overflow-hidden" style={{ backgroundColor: cover.dominantColor ?? undefined }}>
          <NovaImage photo={cover} sizes="100vw" priority className="h-full w-full" />
        </div>
      ) : null}

      <section className="grid-12 gap-y-8 pt-16">
        <h1 className="display col-span-12 text-display-xl">{u.name}</h1>
        <p className="label tabular col-span-12 text-stone">{facts.join(" · ")}</p>
        {u.tagline ? <p className="display col-span-12 text-display-md italic text-stone md:col-span-8">{u.tagline}</p> : null}
        {u.fromNightlyPaise > 0 ? <p className="label tabular col-span-12 text-brass">From {formatINR(u.fromNightlyPaise)} / night</p> : null}
        <Hairline className="col-span-12" />
      </section>

      {u.story ? (
        <section className="grid-12 pt-16">
          <SectionLabel index={1} className="col-span-12 mb-8 md:col-span-3">
            The residence
          </SectionLabel>
          <RichText doc={u.story} className="prose-body col-span-12 flex flex-col gap-4 text-body-lg md:col-span-7 md:col-start-5" />
        </section>
      ) : null}

      {[...byRoom.entries()].map(([room, photos], i) => (
        <section key={room || "more"} className="grid-12 gap-y-6 pt-[var(--spacing-section)]">
          <SectionLabel index={i + 2} className="col-span-12">
            {room || "More"}
          </SectionLabel>
          {photos.map((p, j) => (
            <figure key={p.id} className={j % 3 === 0 ? "col-span-12" : "col-span-12 md:col-span-6"}>
              <NovaImage photo={p} sizes={j % 3 === 0 ? "100vw" : "(min-width: 768px) 50vw, 100vw"} className="h-auto w-full" />
              {p.caption ? <figcaption className="mt-3 text-small text-stone">{p.caption}</figcaption> : null}
            </figure>
          ))}
        </section>
      ))}

      {u.amenityList.length ? (
        <section className="grid-12 gap-y-6 pt-[var(--spacing-section)]">
          <SectionLabel index={byRoom.size + 2} className="col-span-12">
            Amenities
          </SectionLabel>
          <ul className="col-span-12 columns-1 gap-[var(--spacing-gutter)] md:columns-3">
            {u.amenityList.map((a) => (
              <li key={a.name} className="mb-3 break-inside-avoid">
                <span className="display text-2xl">{a.name}</span>
                {a.note ? <span className="block text-small text-stone">{a.note}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {u.houseRules.length || u.cancellationSummary ? (
        <section className="grid-12 gap-y-6 pt-[var(--spacing-section)]">
          <SectionLabel index={byRoom.size + 3} className="col-span-12">
            House rules &amp; cancellation
          </SectionLabel>
          <dl className="col-span-12 grid gap-6 md:col-span-8">
            {u.houseRules.map((r) => (
              <div key={r.title}>
                <dt className="text-bone">{r.title}</dt>
                <dd className="text-stone">{r.body}</dd>
              </div>
            ))}
            {u.cancellationSummary ? (
              <div>
                <dt className="text-bone">Cancellation</dt>
                <dd className="text-stone">{u.cancellationSummary}</dd>
              </div>
            ) : null}
          </dl>
        </section>
      ) : null}
    </main>
  );
}
