import type { Metadata } from "next";
import { getHomepage } from "@/features/homepage/data";
import { businessFacts, businessJsonLd, JsonLd } from "@/features/seo/jsonld";
import { HomeView } from "./_home/home-view";
import { TAGLINE } from "@/lib/brand";

export const metadata: Metadata = {
  title: { absolute: `Urban Nova Stays — ${TAGLINE}` },
  description: "A private collection of residences, kept like private homes. Check dates and book directly.",
};

/** Fully static and cached; refreshed the moment an admin publishes a change. */
export default async function Home() {
  const [data, business] = await Promise.all([getHomepage(), businessFacts()]);
  return (
    <>
      <JsonLd data={businessJsonLd(business)} />
      <HomeView data={data} />
    </>
  );
}
