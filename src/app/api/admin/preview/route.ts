import { draftMode } from "next/headers";
import { redirect } from "next/navigation";
import { AuthError, assertAdmin } from "@/features/auth/guards";
import { loadUnit } from "@/features/units/data";

/**
 * Admin-only: turn on draft mode and open the property exactly as guests will
 * see it, including unpublished changes and Draft/Hidden status. The draft-mode
 * cookie is signed by Next.js, so it can't be forged without this route.
 */
export async function GET(request: Request) {
  try {
    await assertAdmin();
  } catch (e) {
    if (e instanceof AuthError) redirect("/admin/login");
    throw e;
  }
  const unitId = new URL(request.url).searchParams.get("unit") ?? "";
  const loaded = await loadUnit(unitId);
  if (!loaded) return new Response("Not found", { status: 404 });
  (await draftMode()).enable();
  redirect(`/residences/${loaded.merged.slug}`);
}
