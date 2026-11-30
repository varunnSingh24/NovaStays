import { requireAdmin } from "@/features/auth/guards";
import { loadHomepageEditor } from "@/features/homepage/editor-data";
import { HomepageEditor } from "./homepage-editor";

// Admin views block on the server (session + live data).
export const instant = false;
export const metadata = { title: "Homepage" };

export default async function HomepageAdmin() {
  await requireAdmin();
  const data = await loadHomepageEditor();
  return <HomepageEditor data={data} />;
}
