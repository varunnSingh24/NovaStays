"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { cx } from "@/ui/primitives";

export const TABS = [
  { slug: "basics", label: "Basics" },
  { slug: "photos", label: "Photos" },
  { slug: "amenities", label: "Amenities" },
  { slug: "rules", label: "Rules & policies" },
  { slug: "location", label: "Location" },
  { slug: "pricing", label: "Pricing" },
  { slug: "floor-plan", label: "Floor plan" },
  { slug: "seo", label: "SEO" },
] as const;

export function TabNav({ unitId }: { unitId: string }) {
  const active = useSelectedLayoutSegment() ?? "basics";
  return (
    <nav aria-label="Property sections" className="sticky top-0 z-20 overflow-x-auto border-b border-base-line bg-base/95 backdrop-blur-sm">
      <ul className="flex gap-7 px-[var(--spacing-margin)] md:px-12">
        {TABS.map((t) => (
          <li key={t.slug} className="shrink-0">
            <Link
              href={`/admin/properties/${unitId}/${t.slug}`}
              aria-current={active === t.slug ? "page" : undefined}
              className={cx(
                "label -mb-px block border-b py-4",
                active === t.slug ? "border-accent text-text" : "border-transparent text-muted hover:text-text",
              )}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
