import "server-only";
import { db } from "./db";

/**
 * Fixed-window rate limiter in Postgres: one atomic upsert per hit, safe under
 * concurrency. Swappable for Redis later by replacing this file.
 */
export type RateLimitResult = { allowed: boolean; count: number; limit: number; resetAt: Date };

type RawExecutor = { $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T> };

export const RATE_LIMIT_SQL = `
  INSERT INTO "RateLimitBucket" (key, count, "resetAt")
  VALUES ($1, 1, now() + make_interval(secs => $2))
  ON CONFLICT (key) DO UPDATE SET
    count     = CASE WHEN "RateLimitBucket"."resetAt" <= now() THEN 1 ELSE "RateLimitBucket".count + 1 END,
    "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= now() THEN now() + make_interval(secs => $2)
                     ELSE "RateLimitBucket"."resetAt" END
  RETURNING count, "resetAt"`;

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  exec: RawExecutor = db,
): Promise<RateLimitResult> {
  const rows = await exec.$queryRawUnsafe<{ count: number; resetAt: Date }[]>(RATE_LIMIT_SQL, key, windowSeconds);
  const { count, resetAt } = rows[0];
  return { allowed: count <= limit, count, limit, resetAt };
}
