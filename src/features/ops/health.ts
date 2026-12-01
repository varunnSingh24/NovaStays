import "server-only";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

const GROUPS = ["database", "supabase", "supabaseSecret", "adminSession", "booking", "pii", "otpHook", "messaging", "razorpay", "email", "site"] as const;

/** Which configuration groups are complete. Names of missing or malformed variables only, never values. */
export function configStatus() {
  const out: Record<string, { ok: true } | { ok: false; problems: string[] }> = {};
  for (const g of GROUPS) {
    try {
      env(g);
      out[g] = { ok: true };
    } catch (e) {
      const problems = String(e instanceof Error ? e.message : e)
        .split("\n")
        .filter((l) => l.trim().startsWith("•"))
        .map((l) => l.replace(/^\s*•\s*/, "").split(":")[0]);
      out[g] = { ok: false, problems };
    }
  }
  if (!process.env.CRON_SECRET || process.env.CRON_SECRET.length < 16) out.cron = { ok: false, problems: ["CRON_SECRET"] };
  else out.cron = { ok: true };
  return out;
}

/** Is the work getting done? Queue depth, stuck or failed jobs, failed messages and refunds, last webhook. */
export async function queueStatus() {
  const [queued, oldest, failedJobs, failedMessages, failedRefunds, lastWebhook] = await Promise.all([
    db.job.count({ where: { status: "QUEUED", runAt: { lte: new Date() } } }),
    db.job.findFirst({ where: { status: "QUEUED", runAt: { lte: new Date() } }, orderBy: { runAt: "asc" }, select: { runAt: true } }),
    db.job.count({ where: { status: "FAILED", finishedAt: { gte: new Date(Date.now() - 864e5) } } }),
    db.notification.count({ where: { status: "FAILED", createdAt: { gte: new Date(Date.now() - 864e5) } } }),
    db.refund.count({ where: { status: "FAILED" } }),
    db.webhookEvent.findFirst({ orderBy: { receivedAt: "desc" }, select: { receivedAt: true } }),
  ]);
  return {
    dueJobs: queued,
    oldestDueJobSeconds: oldest ? Math.round((Date.now() - oldest.runAt.getTime()) / 1000) : 0,
    failedJobs24h: failedJobs,
    failedMessages24h: failedMessages,
    failedRefunds,
    lastWebhookAt: lastWebhook?.receivedAt.toISOString() ?? null,
  };
}
