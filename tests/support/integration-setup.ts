/**
 * Integration tests run against a REAL Postgres (the exclusion constraints and
 * triggers are the thing under test, so a mock would prove nothing).
 *
 * TEST_DATABASE_URL must point at a disposable database: it is wiped and
 * migrated from scratch with `prisma migrate deploy` before every run.
 */
import "../../scripts/load-env";
import { execFileSync } from "node:child_process";
import pg from "pg";

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Set TEST_DATABASE_URL to a disposable Postgres database to run integration tests.");
  if (/supabase\.(co|com)/.test(url) && !process.env.ALLOW_REMOTE_TEST_DB) {
    throw new Error("TEST_DATABASE_URL points at Supabase. Refusing to wipe it (set ALLOW_REMOTE_TEST_DB=1 if this is really a test project).");
  }

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
  await client.end();

  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DIRECT_URL: url, DATABASE_URL: url },
    stdio: "pipe",
  });
}
