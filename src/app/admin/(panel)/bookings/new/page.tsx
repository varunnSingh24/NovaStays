import Link from "next/link";
import { requireAdmin } from "@/features/auth/guards";
import { countries } from "@/lib/countries";
import { db } from "@/lib/db";
import { SectionLabel } from "@/ui/primitives";
import { ManualBookingForm } from "./form";

export const metadata = { title: "New booking" };
export const instant = false;

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<{ unit?: string; from?: string; to?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const units = await db.unit.findMany({ where: { deletedAt: null, status: { not: "ARCHIVED" } }, orderBy: [{ sortOrder: "asc" }, { number: "asc" }], select: { id: true, name: true, maxGuests: true } });
  return (
    <main className="flex flex-col gap-10 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-4">
        <Link href="/admin/bookings" className="label text-muted hover:text-text">
          ← Bookings
        </Link>
        <SectionLabel index={1}>New booking</SectionLabel>
        <h1 className="display text-display-md">Phone or walk-in</h1>
        <p className="max-w-[60ch] text-muted">
          Confirmed straight away. The database refuses dates that are already booked or blocked, exactly as online. Price comes from the residence&rsquo;s rates with GST; you can agree a different nightly rate.
        </p>
      </header>
      <ManualBookingForm units={units} countries={countries()} initial={{ unitId: sp.unit ?? units[0]?.id ?? "", from: sp.from ?? "", to: sp.to ?? "" }} />
    </main>
  );
}
