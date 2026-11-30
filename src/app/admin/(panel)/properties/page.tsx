import { requireAdmin } from "@/features/auth/guards";
import { db } from "@/lib/db";
import { SectionLabel } from "@/ui/primitives";
import { PropertyList, type PropertyRow } from "./property-list";

export const metadata = { title: "Properties" };
export const instant = false;

export default async function PropertiesPage() {
  const admin = await requireAdmin();
  const today = new Date(new Date().toISOString().slice(0, 10));

  const units = await db.unit.findMany({
    where: { deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { number: "asc" }],
    select: {
      id: true, number: true, name: true, slug: true, type: true, status: true, placeholderFields: true, draftUpdatedAt: true,
      photos: {
        where: { deletedAt: null },
        select: { id: true, status: true, isCover: true, variantVersion: true, widths: true, blurDataUrl: true, sortOrder: true },
        orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }],
      },
      bookings: {
        where: { status: { in: ["CONFIRMED", "CHECKED_IN"] }, checkOut: { gte: today } },
        orderBy: { checkIn: "asc" },
        take: 1,
        select: { checkIn: true, checkOut: true },
      },
    },
  });

  const rows: PropertyRow[] = units.map((u) => {
    const ready = u.photos.filter((p) => p.status === "READY");
    const cover = ready.find((p) => p.isCover) ?? ready[0] ?? null;
    return {
      id: u.id,
      number: u.number,
      name: u.name,
      slug: u.slug,
      type: u.type,
      status: u.status,
      needsInfo: u.placeholderFields.length,
      hasDraft: Boolean(u.draftUpdatedAt),
      photoCount: u.photos.length,
      processing: u.photos.filter((p) => p.status === "PROCESSING" || p.status === "UPLOADING").length,
      cover: cover ? { id: cover.id, variantVersion: cover.variantVersion, widths: cover.widths, blurDataUrl: cover.blurDataUrl } : null,
      nextBooking: u.bookings[0]
        ? { checkIn: u.bookings[0].checkIn.toISOString().slice(0, 10), checkOut: u.bookings[0].checkOut.toISOString().slice(0, 10) }
        : null,
    };
  });

  return (
    <main className="flex flex-col gap-12 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-6">
        <SectionLabel index={1}>Properties</SectionLabel>
        <h1 className="display text-display-lg">The collection</h1>
        <p className="prose-body text-stone">
          Drag to reorder. The order here is the order of the Collection on the homepage, and sets each residence&apos;s number.
        </p>
      </header>
      <PropertyList rows={rows} canCreate={admin.role === "OWNER" || admin.role === "MANAGER"} />
    </main>
  );
}
