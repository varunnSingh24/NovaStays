import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * The CLI (migrate, studio) uses the DIRECT connection: Supabase's session
 * pooler or direct host, port 5432. The app at runtime uses DATABASE_URL
 * (transaction pooler, port 6543) through the pg driver adapter in src/lib/db.ts.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
