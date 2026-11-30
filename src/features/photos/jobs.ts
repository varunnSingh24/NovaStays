/**
 * Wiring between the job queue and the photo pipeline. Used by the HTTP job
 * runner and by scripts/bulk-import.ts, so both go through identical code.
 */
import type { PrismaClient } from "@/generated/prisma/client";
import type { StorageDriver } from "@/lib/storage/types";
import { enqueue, runJobs, type ClaimedJob } from "@/features/jobs/queue";
import { PermanentPhotoError, failPhoto, processPhoto, type ProcessDeps } from "./pipeline";

type Tx = Parameters<typeof enqueue>[0];

export function enqueuePhoto(tx: Tx, photoId: string, variantVersion: number, revision = 0) {
  return enqueue(tx, "PROCESS_PHOTO", { photoId }, { dedupeKey: `photo:${photoId}:v${variantVersion}:r${revision}`, maxAttempts: 4 });
}

const photoIdOf = (job: ClaimedJob) => (job.payload as { photoId?: string } | null)?.photoId ?? "";

export function runPhotoJobs(
  deps: { db: PrismaClient; storage: StorageDriver; onReady?: ProcessDeps["onReady"] },
  opts: { budgetMs?: number } = {},
) {
  const handle = async (job: ClaimedJob) => {
    await processPhoto(photoIdOf(job), deps);
  };
  return runJobs(
    deps.db,
    { PROCESS_PHOTO: handle, REPROCESS_PHOTO: handle },
    {
      budgetMs: opts.budgetMs,
      isPermanent: (e) => e instanceof PermanentPhotoError,
      onGiveUp: async (job, message) => {
        const id = photoIdOf(job);
        if (!id) return;
        const friendly =
          message.startsWith("This ") || message.startsWith("Photos ")
            ? message
            : "Processing failed after several tries. Retry, or replace the file.";
        await failPhoto(deps.db, id, friendly);
      },
    },
  );
}
