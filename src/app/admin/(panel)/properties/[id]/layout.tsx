import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireAdmin } from "@/features/auth/guards";
import { publishBlockers, remainingPlaceholders } from "@/features/units/editable";
import { loadUnit, publishFacts } from "@/features/units/data";
import { describePlaceholders } from "@/features/units/needs-info";
import { StatusBadge } from "@/ui/admin-kit";
import { SectionLabel } from "@/ui/primitives";
import { TabNav } from "./tab-nav";
import { UnitActions } from "./unit-actions";

export const instant = false;

export default async function UnitLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const loaded = await loadUnit(id);
  if (!loaded) notFound();
  const { unit, draft } = loaded;

  const facts = await publishFacts(id);
  // Blockers as they'd be AFTER publishing the current draft.
  const blockers = publishBlockers({ ...facts, placeholderFields: remainingPlaceholders(unit.placeholderFields, draft) });
  const pending = Object.keys(draft);
  const stillNeeded = describePlaceholders(remainingPlaceholders(unit.placeholderFields, draft));

  return (
    <main className="flex flex-col">
      <header className="flex flex-col gap-6 border-b border-base-line p-[var(--spacing-margin)] md:px-12 md:pt-10">
        <Link href="/admin/properties" className="label text-muted hover:text-text">
          ← All properties
        </Link>
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-col gap-3">
            <SectionLabel index={unit.number}>{unit.deletedAt ? "In Trash" : "Property"}</SectionLabel>
            <h1 className="display text-display-md">{loaded.merged.name}</h1>
            <div className="flex flex-wrap items-center gap-4 text-small text-muted">
              <StatusBadge status={unit.deletedAt ? "TRASH" : unit.status} />
              <span className="tabular">/residences/{loaded.merged.slug}</span>
              {pending.length ? <span className="label text-accent">Unpublished changes · {pending.length}</span> : null}
            </div>
          </div>
          <UnitActions
            unitId={id}
            name={unit.name}
            status={unit.status}
            trashed={Boolean(unit.deletedAt)}
            hasDraft={pending.length > 0}
            blockers={blockers}
            isOwner={admin.role === "OWNER"}
          />
        </div>
        {stillNeeded.length ? (
          <details className="border-l border-accent pl-4 text-small text-muted">
            <summary className="label cursor-pointer text-accent">Needs info · {stillNeeded.length}</summary>
            <p className="mt-2">{stillNeeded.join(" · ")}</p>
          </details>
        ) : null}
      </header>
      <TabNav unitId={id} />
      <div className="p-[var(--spacing-margin)] md:p-12">{children}</div>
    </main>
  );
}
