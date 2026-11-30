import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/auth/guards";
import { loadUnit } from "@/features/units/data";
import { db } from "@/lib/db";
import { SeoForm } from "./seo-form";

// Admin views block on the server (session + live data); see the property layout.
export const instant = false;
export const metadata = { title: "SEO" };

export default async function SeoTab({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [loaded, photos] = await Promise.all([
    loadUnit(id),
    db.photo.findMany({
      where: { unitId: id, deletedAt: null, status: "READY" },
      orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }],
      select: { id: true, variantVersion: true, widths: true, altText: true, orientation: true },
    }),
  ]);
  if (!loaded) notFound();
  const m = loaded.merged;
  return (
    <SeoForm
      unitId={id}
      initial={{ seoTitle: m.seoTitle, seoDescription: m.seoDescription, ogPhotoId: m.ogPhotoId }}
      fallbacks={{ title: `${m.name} — Urban Nova Stays`, description: m.tagline ?? "", slug: m.slug }}
      photos={photos}
    />
  );
}
