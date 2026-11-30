import "server-only";
import { revalidateTag } from "next/cache";

/**
 * After an admin change, the next visitor gets fresh content: no stale window
 * (expire: 0). Changes are rare, so the occasional blocking revalidation costs nothing.
 */
export function revalidateUnit(unitId: string | null) {
  const now = { expire: 0 };
  revalidateTag("units", now);
  revalidateTag("homepage", now);
  if (unitId) revalidateTag(`unit:${unitId}`, now);
}
