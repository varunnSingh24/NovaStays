import { config } from "dotenv";
import { defineConfig } from "prisma/config";

import { applyEnvAliases } from "./src/lib/env-aliases";

config({ path: [".env.local", ".env"], quiet: true }); // same precedence as Next.js
applyEnvAliases(); // Vercel's Supabase integration names, if that's what's set

/**
 * The CLI (migrate, studio) uses the DIRECT connection: Supabase's session
 * pooler or direct host, port 5432. The app at runtime uses DATABASE_URL
 * (transaction pooler, port 6543) through the pg driver adapter in src/lib/db.ts.
 */
// `||`, not `??`: a variable saved with an empty value counts as missing.
const url = process.env.DIRECT_URL || process.env.DATABASE_URL || "";
if (!url) {
  const where = process.env.VERCEL ? ` (Vercel ${process.env.VERCEL_ENV ?? ""} build)` : "";
  console.error(
    `\n✗ No database address${where}: DIRECT_URL and DATABASE_URL are both missing or empty.\n` +
      "  On Vercel: Settings → Environment Variables. Add both, with values, ticking Production and Preview, then redeploy.\n" +
      `  Variables this build can see that look related: ${Object.keys(process.env).filter((k) => /^(DATABASE_URL|DIRECT_URL|POSTGRES_\w+|\w*SUPABASE\w*)$/.test(k)).join(", ") || "none"}\n`,
  );
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url,
  },
});
