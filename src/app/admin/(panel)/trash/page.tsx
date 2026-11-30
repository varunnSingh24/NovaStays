import Link from "next/link";
import { requireAdmin } from "@/features/auth/guards";
import { db } from "@/lib/db";
import { SectionLabel } from "@/ui/primitives";
import { TrashActions } from "./trash-actions";

export const metadata = { title: "Trash" };
export const instant = false;

const DAY = 864e5;

export default async function TrashPage() {
  const admin = await requireAdmin();
  const [units, photos] = await Promise.all([
    db.unit.findMany({ where: { deletedAt: { not: null } }, orderBy: { deletedAt: "desc" }, select: { id: true, name: true, deletedAt: true } }),
    db.photo.findMany({
      where: { deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
      select: { id: true, deletedAt: true, originalName: true, unit: { select: { id: true, name: true } } },
      take: 200,
    }),
  ]);
  const removedOn = (d: Date) => new Date(d.getTime() + 30 * DAY).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

  return (
    <main className="flex max-w-5xl flex-col gap-14 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-4">
        <SectionLabel index={0}>Trash</SectionLabel>
        <h1 className="display text-display-lg">Trash</h1>
        <p className="prose-body text-stone">Deleted properties and photos wait here for 30 days, then are removed for good.</p>
      </header>

      <section aria-labelledby="t-units" className="flex flex-col gap-4">
        <h2 id="t-units" className="label text-stone">Properties · {units.length}</h2>
        {units.length === 0 ? <p className="text-stone">Nothing here.</p> : null}
        <ul className="flex flex-col border-t border-ink-line">
          {units.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-ink-line py-4">
              <Link href={`/admin/properties/${u.id}/basics`} className="display text-2xl hover:text-brass">
                {u.name}
              </Link>
              <span className="tabular text-small text-stone">Removed for good on {removedOn(u.deletedAt!)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="t-photos" className="flex flex-col gap-4">
        <h2 id="t-photos" className="label text-stone">Photos · {photos.length}</h2>
        {photos.length === 0 ? <p className="text-stone">Nothing here.</p> : null}
        <ul className="flex flex-col border-t border-ink-line">
          {photos.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-ink-line py-3 text-small">
              <span className="text-bone">{p.originalName}</span>
              <span className="text-stone">{p.unit?.name ?? "Brand library"}</span>
              <span className="tabular text-stone">Removed {removedOn(p.deletedAt!)}</span>
              <TrashActions photoId={p.id} canPurge={admin.role === "OWNER"} />
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
