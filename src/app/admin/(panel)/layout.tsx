import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { signOutAdmin } from "@/features/auth/actions";
import { requireAdmin } from "@/features/auth/guards";
import { Toaster } from "@/ui/admin-kit";
import { Button, Wordmark } from "@/ui/primitives";

export const metadata: Metadata = { title: { default: "Admin", template: "%s — Admin" }, robots: { index: false } };

// Every admin view reads the session. Let these navigations block on the server
// instead of prerendering a static shell (Cache Components).
export const instant = false;

const nav = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/bookings", label: "Bookings" },
  { href: "/admin/calendar", label: "Calendar" },
  { href: "/admin/properties", label: "Properties" },
  { href: "/admin/rates", label: "Rates" },
  { href: "/admin/coupons", label: "Offer codes" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/homepage", label: "Homepage" },
  { href: "/admin/reviews", label: "Reviews" },
  { href: "/admin/brand-photos", label: "Brand photos" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/legal", label: "Legal pages" },
  { href: "/admin/audit", label: "Activity" },
  { href: "/admin/trash", label: "Trash" },
] as const;

export default async function AdminPanelLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <aside className="flex flex-col gap-10 border-b border-base-line p-[var(--spacing-margin)] md:sticky md:top-0 md:h-dvh md:border-r md:border-b-0 md:p-8">
        <Link href="/admin" aria-label="Admin overview">
          <Wordmark size="sm" />
        </Link>
        <nav aria-label="Admin">
          <ul className="flex gap-6 overflow-x-auto md:flex-col md:gap-3">
            {nav.map((item) => (
              <li key={item.href} className="shrink-0">
                <Link href={item.href} className="label text-text hover:text-accent">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-auto hidden flex-col gap-3 md:flex">
          <p className="text-small text-muted">
            {admin.email}
            <br />
            <span className="label text-accent">{admin.role === "OWNER" ? "Owner" : "Manager"}</span>
          </p>
          <form action={signOutAdmin}>
            <Button variant="quiet" type="submit">
              Sign out
            </Button>
          </form>
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
      <Toaster />
    </div>
  );
}
