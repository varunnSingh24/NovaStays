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
  { href: "/admin", label: "Overview", phase: null },
  { href: "/admin/properties", label: "Properties", phase: null },
  { href: "/admin/brand-photos", label: "Brand photos", phase: null },
  { href: "/admin/trash", label: "Trash", phase: null },
  { href: "/admin/homepage", label: "Homepage", phase: null },
  { href: "/admin/reviews", label: "Reviews", phase: null },
  { href: "/admin/calendar", label: "Calendar", phase: 7 },
  { href: "/admin/bookings", label: "Bookings", phase: 7 },
  { href: "/admin/rates", label: "Rates", phase: 7 },
  { href: "/admin/settings", label: "Settings", phase: 7 },
] as const;

export default async function AdminPanelLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <aside className="flex flex-col gap-10 border-b border-ink-line p-[var(--spacing-margin)] md:sticky md:top-0 md:h-dvh md:border-r md:border-b-0 md:p-8">
        <Link href="/admin" aria-label="Admin overview">
          <Wordmark size="sm" />
        </Link>
        <nav aria-label="Admin">
          <ul className="flex gap-6 overflow-x-auto md:flex-col md:gap-4">
            {nav.map((item) => (
              <li key={item.href} className="shrink-0">
                {item.phase ? (
                  <span className="label flex items-baseline gap-2 text-stone/50" aria-disabled>
                    {item.label}
                    <span className="tabular text-[0.625rem]">P{item.phase}</span>
                  </span>
                ) : (
                  <Link href={item.href} className="label text-bone hover:text-brass">
                    {item.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-auto hidden flex-col gap-3 md:flex">
          <p className="text-small text-stone">
            {admin.email}
            <br />
            <span className="label text-brass">{admin.role === "OWNER" ? "Owner" : "Manager"}</span>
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
