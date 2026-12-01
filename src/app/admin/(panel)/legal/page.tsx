import { requireAdmin } from "@/features/auth/guards";
import { db } from "@/lib/db";
import { SectionLabel } from "@/ui/primitives";
import { LegalEditor } from "./editor";

export const metadata = { title: "Legal pages" };
export const instant = false;

const ORDER = ["terms", "privacy", "cancellation-refund", "house-rules", "contact"];

export default async function LegalAdminPage() {
  const admin = await requireAdmin();
  const pages = (await db.legalPage.findMany()).sort((a, b) => ORDER.indexOf(a.slug) - ORDER.indexOf(b.slug));
  const drafts = pages.filter((p) => !p.reviewedAt).length;
  return (
    <main className="flex flex-col gap-10 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-4">
        <SectionLabel index={1}>Legal pages</SectionLabel>
        <h1 className="display text-display-md">{drafts ? `${drafts} draft${drafts === 1 ? "" : "s"} for your lawyer` : "All reviewed"}</h1>
        <div className="flex max-w-[70ch] flex-col gap-3 text-stone">
          <p>These are starting drafts that describe how this site works. They are not legal advice: have a lawyer review and edit them before you open for bookings, then mark each one reviewed. Drafts are hidden from search engines and say so on the page.</p>
          <p className="text-small">
            Formatting: <code>## Heading</code>, <code>- bullet</code>, <code>**bold**</code>, <code>[text](/link)</code>. Business details are filled from Settings: <code>{"{{businessName}}"}</code> <code>{"{{legalName}}"}</code> <code>{"{{address}}"}</code> <code>{"{{city}}"}</code> <code>{"{{email}}"}</code> <code>{"{{phone}}"}</code> <code>{"{{whatsapp}}"}</code> <code>{"{{gstin}}"}</code> <code>{"{{checkInTime}}"}</code> <code>{"{{checkOutTime}}"}</code> <code>{"{{idRetentionDays}}"}</code>. On a line of its own, <code>{"{{policies}}"}</code> lists the cancellation policies in use and <code>{"{{residenceRules}}"}</code> each residence&rsquo;s rules. Anything not yet in Settings reads &ldquo;(to be confirmed)&rdquo;.
          </p>
        </div>
      </header>
      <div className="flex flex-col gap-8">
        {pages.map((p) => (
          <LegalEditor key={p.slug} slug={p.slug} initial={{ title: p.title, body: p.body }} reviewedAt={p.reviewedAt?.toISOString() ?? null} readOnly={admin.role !== "OWNER"} />
        ))}
      </div>
    </main>
  );
}
