/**
 * A job that runs out of retries raises an error alert (Sentry, when configured),
 * grouped by job type. Retries along the way stay quiet.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { enqueue, runJobs } from "@/features/jobs/queue";
import { TEST_URL } from "../support/db";

const reportError = vi.hoisted(() => vi.fn());
vi.mock("@/features/monitoring/report", () => ({ reportError }));

let db: PrismaClient;
beforeAll(() => {
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_URL, max: 4 }) });
});
afterAll(async () => {
  await db.job.deleteMany({});
  await db.$disconnect();
});
beforeEach(async () => {
  reportError.mockClear();
  await db.job.deleteMany({});
});

const failing = {
  SEND_NOTIFICATION: async () => {
    throw new Error("Resend: 503 Service Unavailable");
  },
};

describe("job give-up alerts", () => {
  it("stays quiet while retrying, alerts once when out of attempts", async () => {
    const id = (await enqueue(db, "SEND_NOTIFICATION", { test: true }, { maxAttempts: 2 }))!;

    expect(await runJobs(db, failing)).toEqual({ succeeded: 0, retried: 1, failed: 0 });
    expect(reportError).not.toHaveBeenCalled();

    await db.job.update({ where: { id }, data: { runAt: new Date(0) } });
    expect(await runJobs(db, failing)).toEqual({ succeeded: 0, retried: 0, failed: 1 });
    expect(reportError).toHaveBeenCalledTimes(1);
    const [error, where, extra, opts] = reportError.mock.calls[0];
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("SEND_NOTIFICATION job failed after 2 attempts: Resend: 503 Service Unavailable");
    expect(where).toBe("jobs");
    expect(extra).toEqual({ type: "SEND_NOTIFICATION", attempts: 2, jobId: id });
    expect(opts).toEqual({ fingerprint: ["job-gave-up", "SEND_NOTIFICATION"] });
  });

  it("alerts straight away for a permanent failure", async () => {
    await enqueue(db, "SEND_NOTIFICATION", { test: true });
    expect(await runJobs(db, failing, { isPermanent: () => true })).toEqual({ succeeded: 0, retried: 0, failed: 1 });
    expect(reportError).toHaveBeenCalledTimes(1);
  });
});
