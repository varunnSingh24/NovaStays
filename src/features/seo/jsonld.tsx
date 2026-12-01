import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { photoSrc } from "@/features/photos/keys";
import type { ResidenceView } from "@/features/units/public";
import { db } from "@/lib/db";

/**
 * Structured data (schema.org JSON-LD) for search engines. Only facts that
 * are filled in go in (nothing flagged "Needs info"), the exact address stays
 * private until booking (locality only), and there are no review ratings:
 * Google doesn't allow a business to mark up reviews of itself.
 */
const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

export function JsonLd({ data }: { data: object }) {
  // "<" escaped so text can never close the script element.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export async function businessFacts() {
  "use cache";
  cacheLife("max");
  cacheTag("settings");
  const s = await db.settings.findUnique({ where: { id: 1 } });
  const ph = new Set(s?.placeholderFields ?? []);
  const known = (group: string, v: string | null | undefined) => (v && !ph.has(group) ? v : undefined);
  const social = (s?.socialLinks as Record<string, string | null> | null) ?? {};
  return {
    name: s?.businessName ?? "Urban Nova Stays",
    legalName: known("legalName", s?.legalName),
    telephone: known("phone", s?.phone),
    email: known("email", s?.email),
    city: known("city", s?.city),
    region: known("address", s?.state),
    sameAs: Object.values(social).filter((u): u is string => typeof u === "string" && u.startsWith("https://")),
  };
}

const locality = (f: Awaited<ReturnType<typeof businessFacts>>) =>
  f.city ? { "@type": "PostalAddress", addressLocality: f.city, ...(f.region ? { addressRegion: f.region } : {}), addressCountry: "IN" } : undefined;

export function businessJsonLd(f: Awaited<ReturnType<typeof businessFacts>>) {
  return {
    "@context": "https://schema.org",
    "@type": "LodgingBusiness",
    "@id": `${site()}/#business`,
    name: f.name,
    ...(f.legalName ? { legalName: f.legalName } : {}),
    url: `${site()}/`,
    ...(f.telephone ? { telephone: f.telephone } : {}),
    ...(f.email ? { email: f.email } : {}),
    ...(locality(f) ? { address: locality(f) } : {}),
    ...(f.sameAs.length ? { sameAs: f.sameAs } : {}),
    currenciesAccepted: "INR",
    paymentAccepted: "UPI, credit card, debit card, net banking",
  };
}

/** A residence: VacationRental containing one Accommodation, plus breadcrumbs. */
export function residenceJsonLd(u: ResidenceView, f: Awaited<ReturnType<typeof businessFacts>>) {
  const ph = new Set(u.placeholderFields);
  const url = `${site()}/residences/${u.slug}`;
  const has = (field: string, v: unknown) => !ph.has(field) && v != null && v !== "" && v !== 0;
  const images = u.photos.slice(0, 12).map((p) => photoSrc(p, 1600, "webp"));
  const accommodation = {
    "@type": "Accommodation",
    name: u.name,
    ...(has("maxGuests", u.maxGuests) ? { occupancy: { "@type": "QuantitativeValue", maxValue: u.maxGuests } } : {}),
    ...(has("bedrooms", u.bedrooms) ? { numberOfBedrooms: u.bedrooms } : {}),
    ...(has("bathrooms", u.bathrooms) ? { numberOfBathroomsTotal: Number(u.bathrooms) } : {}),
    ...(has("areaSqft", u.areaSqft) ? { floorSize: { "@type": "QuantitativeValue", value: u.areaSqft, unitCode: "FTK" } } : {}),
    ...(u.amenityList.length ? { amenityFeature: u.amenityList.map((a) => ({ "@type": "LocationFeatureSpecification", name: a.name, value: true })) } : {}),
  };
  return [
    {
      "@context": "https://schema.org",
      "@type": "VacationRental",
      "@id": `${url}#rental`,
      name: u.name,
      url,
      identifier: u.slug,
      ...(has("tagline", u.tagline) ? { description: u.tagline } : {}),
      ...(images.length ? { image: images } : {}),
      ...(locality(f) ? { address: locality(f) } : {}),
      ...(u.checkInFrom ? { checkinTime: u.checkInFrom } : {}),
      ...(u.checkOutBy ? { checkoutTime: u.checkOutBy } : {}),
      containsPlace: accommodation,
      brand: { "@id": `${site()}/#business` },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: f.name, item: `${site()}/` },
        { "@type": "ListItem", position: 2, name: u.name, item: url },
      ],
    },
  ];
}
