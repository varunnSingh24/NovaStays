import { configStatus, queueStatus } from "@/features/ops/health";
import { cronAuthorised } from "@/lib/cron-auth";
import { db } from "@/lib/db";

/**
 * GET /api/health — for an uptime monitor: 200 if the site can reach its
 * database, 503 if not. With `Authorization: Bearer $CRON_SECRET` it also
 * reports which settings are missing and whether jobs are keeping up
 * (variable names only, never values).
 */
export async function GET(request: Request) {
  let database = true;
  try {
    await db.$queryRaw`SELECT 1`;
  } catch {
    database = false;
  }
  const body: Record<string, unknown> = { ok: database, database: database ? "up" : "down", time: new Date().toISOString() };
  if (cronAuthorised(request)) {
    body.config = configStatus();
    if (database) body.queues = await queueStatus();
  }
  return Response.json(body, { status: database ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
