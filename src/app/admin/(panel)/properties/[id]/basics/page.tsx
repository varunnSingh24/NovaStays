import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/auth/guards";
import { loadUnit } from "@/features/units/data";
import { remainingPlaceholders } from "@/features/units/editable";
import { BasicsForm } from "./basics-form";

// Admin views block on the server (session + live data); see the property layout.
export const instant = false;
export const metadata = { title: "Basics" };

export default async function BasicsTab({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const loaded = await loadUnit(id);
  if (!loaded) notFound();
  const m = loaded.merged;
  return (
    <BasicsForm
      unitId={id}
      initial={{
        name: m.name, slug: m.slug, type: m.type, tagline: m.tagline, story: m.story, maxGuests: m.maxGuests, baseGuests: m.baseGuests,
        bedrooms: m.bedrooms, beds: m.beds, bathrooms: m.bathrooms, areaSqft: m.areaSqft, floor: m.floor, view: m.view,
        signatureFeature: m.signatureFeature, specs: m.specs,
      }}
      liveSlug={loaded.unit.slug}
      neverPublished={!loaded.unit.publishedAt}
      placeholders={remainingPlaceholders(loaded.unit.placeholderFields, loaded.draft)}
    />
  );
}
