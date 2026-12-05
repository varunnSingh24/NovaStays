/** Vercel's Supabase integration variable names map onto the site's own; explicit values win. */
import { describe, expect, it } from "vitest";
import { applyEnvAliases, pgConnectionString } from "@/lib/env-aliases";

describe("env aliases", () => {
  it("fills the site's names from the integration's", () => {
    const env = applyEnvAliases({
      POSTGRES_PRISMA_URL: "postgres://a@pooler:6543/postgres?pgbouncer=true",
      POSTGRES_URL: "postgres://b@pooler:6543/postgres",
      POSTGRES_URL_NON_POOLING: "postgres://c@pooler:5432/postgres",
      SUPABASE_URL: "https://ref.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-0123456789",
      SUPABASE_SERVICE_ROLE_KEY: "service-key-0123456789",
    });
    expect(env).toMatchObject({
      DATABASE_URL: "postgres://a@pooler:6543/postgres?pgbouncer=true",
      DIRECT_URL: "postgres://c@pooler:5432/postgres",
      NEXT_PUBLIC_SUPABASE_URL: "https://ref.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "anon-key-0123456789",
      SUPABASE_SECRET_KEY: "service-key-0123456789",
    });
  });
  it("never overrides a value set under the site's own name; empty counts as unset", () => {
    const env = applyEnvAliases({ DATABASE_URL: "mine", DIRECT_URL: "  ", POSTGRES_URL: "theirs", POSTGRES_URL_NON_POOLING: "theirs-direct" });
    expect(env.DATABASE_URL).toBe("mine");
    expect(env.DIRECT_URL).toBe("theirs-direct");
    expect(applyEnvAliases({}).DATABASE_URL).toBeUndefined();
  });
  it("sslmode=require means encrypted, as in libpq", () => {
    expect(pgConnectionString("postgres://h/db?sslmode=require")).toBe("postgres://h/db?sslmode=require&uselibpqcompat=true");
    expect(pgConnectionString("postgres://h/db")).toBe("postgres://h/db");
    expect(pgConnectionString("postgres://h/db?sslmode=verify-full")).toBe("postgres://h/db?sslmode=verify-full");
  });
});
