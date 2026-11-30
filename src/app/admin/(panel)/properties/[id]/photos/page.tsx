import { requireAdmin } from "@/features/auth/guards";
import { can } from "@/features/auth/access";
import { loadPhotoManager } from "@/features/photos/data";
import { PhotoManager } from "../../../_photos/photo-manager";

// Admin views block on the server (session + live data); see the property layout.
export const instant = false;
export const metadata = { title: "Photos" };
// Uploads finish by processing in after(); give it the time AVIF needs.
export const maxDuration = 300;

export default async function PhotosTab({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const data = await loadPhotoManager(id);
  return <PhotoManager unitId={id} {...data} canDelete={can(admin.role, "photos.delete")} />;
}
