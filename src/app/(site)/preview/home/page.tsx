import type { Metadata } from "next";
import { requireAdmin } from "@/features/auth/guards";
import { getHomepagePreview } from "@/features/homepage/data";
import { HomeView } from "../../_home/home-view";

export const metadata: Metadata = { title: "Homepage preview", robots: { index: false, follow: false } };
// Admin-only, reads drafts: always rendered per request.
export const instant = false;

/** The homepage with unpublished edits, unpublished residences and placeholder copy shown. */
export default async function HomePreview() {
  await requireAdmin();
  const data = await getHomepagePreview();
  return (
    <>
      <div className="label fixed inset-x-0 top-0 z-[60] flex items-center justify-between bg-accent px-[var(--spacing-margin)] py-2 text-base-raised">
        <span>Homepage preview · drafts and placeholders included · not public</span>
        <a href="/admin/homepage" className="underline underline-offset-4">Back to the editor</a>
      </div>
      <HomeView data={data} />
    </>
  );
}
