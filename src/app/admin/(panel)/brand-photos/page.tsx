import { can } from "@/features/auth/access";
import { requireAdmin } from "@/features/auth/guards";
import { loadPhotoManager } from "@/features/photos/data";
import { SectionLabel } from "@/ui/primitives";
import { PhotoManager } from "../_photos/photo-manager";
import { ReprocessAll } from "./reprocess-all";

export const metadata = { title: "Brand photos" };
export const instant = false;
export const maxDuration = 300;

export default async function BrandPhotosPage() {
  const admin = await requireAdmin();
  const data = await loadPhotoManager(null);
  return (
    <main className="flex flex-col gap-12 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-6">
        <SectionLabel index={0}>Brand library</SectionLabel>
        <h1 className="display text-display-lg">Brand photos</h1>
        <p className="prose-body text-stone">Site-wide images that don&apos;t belong to one residence: the building, the street, the city at night.</p>
        {admin.role === "OWNER" ? <ReprocessAll /> : null}
      </header>
      <PhotoManager unitId={null} {...data} canDelete={can(admin.role, "photos.delete")} />
    </main>
  );
}
