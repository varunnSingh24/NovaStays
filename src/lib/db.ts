import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";
import { pgConnectionString } from "./env-aliases";

/**
 * One Prisma client per server instance (reused across hot reloads in dev).
 * Connects through the pg driver adapter to Supabase's transaction pooler.
 * Transactions and advisory transaction locks work in transaction mode, which is
 * all the booking engine needs. Session-level features (LISTEN, session advisory
 * locks) are deliberately not used.
 */
function createClient() {
  const adapter = new PrismaPg({
    connectionString: pgConnectionString(env("database").DATABASE_URL),
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
  });
  return new PrismaClient({ adapter, log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"] });
}

const globalForPrisma = globalThis as unknown as { __prisma?: ReturnType<typeof createClient> };

export const db = globalForPrisma.__prisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.__prisma = db;
