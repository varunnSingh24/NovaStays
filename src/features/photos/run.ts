import "server-only";
import { revalidateTag } from "next/cache";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";
import { runPhotoJobs } from "./jobs";

/** Public pages that show a unit's photos refresh as soon as one is ready. */
export function revalidatePhotoConsumers(unitId: string | null) {
  revalidateTag("homepage", "max");
  revalidateTag("units", "max");
  if (unitId) revalidateTag(`unit:${unitId}`, "max");
}

/** Process queued photos now, inside the current request's lifetime (call from after()). */
export function processQueuedPhotos(budgetMs = 240_000) {
  return runPhotoJobs(
    {
      db,
      storage: storage(),
      onReady: (p) => {
        try {
          revalidatePhotoConsumers(p.unitId);
        } catch {
          // Outside a request scope (e.g. CLI) there's nothing to revalidate.
        }
      },
    },
    { budgetMs },
  );
}
