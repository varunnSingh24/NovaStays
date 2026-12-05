/**
 * Postgres job queue.
 *
 *  • enqueue() can join the caller's transaction, so a job exists if and only if
 *    the change that needs it committed (outbox pattern).
 *  • claim() uses FOR UPDATE SKIP LOCKED: concurrent runners never take the same job.
 *  • A job that crashed mid-run (lockedAt older than STALE_AFTER) is picked up again.
 *  • Failures retry with exponential backoff up to maxAttempts, then stay FAILED.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { JobType } from "@/generated/prisma/enums";
import { reportError } from "@/features/monitoring/report";

type Tx = Prisma.TransactionClient | PrismaClient;

export type ClaimedJob = { id: string; type: JobType; payload: Prisma.JsonValue; attempts: number; maxAttempts: number };

const STALE_AFTER_SECONDS = 600;

export async function enqueue(
  tx: Tx,
  type: JobType,
  payload: Prisma.InputJsonValue,
  opts: { dedupeKey?: string; runAt?: Date; maxAttempts?: number } = {},
) {
  // A dedupe key makes enqueueing idempotent: the same work is never queued twice.
  const rows = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO "Job" (id, type, payload, "dedupeKey", "runAt", "maxAttempts")
    VALUES (${`job_${crypto.randomUUID()}`}, ${type}::"JobType", ${JSON.stringify(payload)}::jsonb, ${opts.dedupeKey ?? null},
            ${opts.runAt ?? new Date()}, ${opts.maxAttempts ?? 5})
    ON CONFLICT ("dedupeKey") DO NOTHING
    RETURNING id`;
  return rows[0]?.id ?? null;
}

export async function claim(db: PrismaClient, workerId: string, limit = 1, types?: JobType[]): Promise<ClaimedJob[]> {
  // Each runner only takes the job types it has handlers for (photos and bookings run separately).
  const only = types?.length ? types : null;
  return db.$queryRaw<ClaimedJob[]>`
    UPDATE "Job" SET status = 'RUNNING', "lockedAt" = now(), "lockedBy" = ${workerId}, attempts = attempts + 1
    WHERE id IN (
      SELECT id FROM "Job"
      WHERE ((status = 'QUEUED' AND "runAt" <= now())
         OR (status = 'RUNNING' AND "lockedAt" < now() - make_interval(secs => ${STALE_AFTER_SECONDS})))
        AND (${only}::text[] IS NULL OR type::text = ANY(${only}::text[]))
      ORDER BY "runAt"
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, type, payload, attempts, "maxAttempts"`;
}

export async function succeed(db: PrismaClient, id: string) {
  await db.job.update({ where: { id }, data: { status: "SUCCEEDED", finishedAt: new Date(), lastError: null, lockedAt: null } });
}

/** Backoff: 30s, 1m, 2m, 4m, … capped at 30 minutes. */
export function backoffSeconds(attempts: number) {
  return Math.min(30 * 2 ** Math.max(0, attempts - 1), 1800);
}

export async function fail(db: PrismaClient, job: ClaimedJob, error: string, opts: { permanent?: boolean } = {}) {
  const giveUp = opts.permanent || job.attempts >= job.maxAttempts;
  await db.job.update({
    where: { id: job.id },
    data: giveUp
      ? { status: "FAILED", finishedAt: new Date(), lastError: error.slice(0, 2000), lockedAt: null }
      : {
          status: "QUEUED",
          lastError: error.slice(0, 2000),
          lockedAt: null,
          runAt: new Date(Date.now() + backoffSeconds(job.attempts) * 1000),
        },
  });
  return giveUp;
}

export type Handler = (job: ClaimedJob) => Promise<void>;
export type Handlers = Partial<Record<JobType, Handler>>;
export type PermanentCheck = (e: unknown) => boolean;

/**
 * Run queued jobs until there are none left or the time budget is spent.
 * `onGiveUp` lets a handler record a user-facing failure (e.g. photo FAILED).
 */
export async function runJobs(
  db: PrismaClient,
  handlers: Handlers,
  opts: {
    workerId?: string;
    budgetMs?: number;
    isPermanent?: PermanentCheck;
    onGiveUp?: (job: ClaimedJob, message: string) => Promise<void>;
  } = {},
) {
  const workerId = opts.workerId ?? `w_${crypto.randomUUID().slice(0, 8)}`;
  const deadline = Date.now() + (opts.budgetMs ?? 240_000);
  const stats = { succeeded: 0, retried: 0, failed: 0 };

  while (Date.now() < deadline) {
    const [job] = await claim(db, workerId, 1, Object.keys(handlers) as JobType[]);
    if (!job) break;
    const handler = handlers[job.type];
    try {
      if (!handler) throw new Error(`No handler for ${job.type}`);
      await handler(job);
      await succeed(db, job.id);
      stats.succeeded++;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const gaveUp = await fail(db, job, message, { permanent: opts.isPermanent?.(e) });
      if (gaveUp) {
        stats.failed++;
        // Out of retries: this needs a person (it also shows in Admin → Overview).
        reportError(new Error(`${job.type} job failed after ${job.attempts} attempts: ${message}`), "jobs", { type: job.type, attempts: job.attempts, jobId: job.id }, { fingerprint: ["job-gave-up", job.type] });
        await opts.onGiveUp?.(job, message);
      } else stats.retried++;
    }
  }
  return stats;
}
