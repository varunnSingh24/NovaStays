/**
 * Vercel's Supabase integration adds its own variable names. This maps them
 * onto the names the site uses, so connecting the two in Vercel is enough.
 * Anything you set yourself under the site's own names always wins.
 *
 *   DATABASE_URL                          ← POSTGRES_PRISMA_URL, POSTGRES_URL       (transaction pooler, runtime)
 *   DIRECT_URL                            ← POSTGRES_URL_NON_POOLING                (migrations)
 *   NEXT_PUBLIC_SUPABASE_URL              ← SUPABASE_URL
 *   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY  ← NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_ANON_KEY
 *   SUPABASE_SECRET_KEY                   ← SUPABASE_SERVICE_ROLE_KEY
 *
 * No imports, so next.config.ts, prisma.config.ts and scripts can all use it.
 */
type Env = Record<string, string | undefined>;

const ALIASES: [target: string, sources: string[]][] = [
  ["DATABASE_URL", ["POSTGRES_PRISMA_URL", "POSTGRES_URL"]],
  ["DIRECT_URL", ["POSTGRES_URL_NON_POOLING"]],
  ["NEXT_PUBLIC_SUPABASE_URL", ["SUPABASE_URL"]],
  ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", ["NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY"]],
  ["SUPABASE_SECRET_KEY", ["SUPABASE_SERVICE_ROLE_KEY"]],
];

export function applyEnvAliases(env: Env = process.env) {
  for (const [target, sources] of ALIASES) {
    if (env[target]?.trim()) continue;
    const value = sources.map((s) => env[s]?.trim()).find(Boolean);
    if (value) env[target] = value;
  }
  return env;
}

/**
 * For the node-postgres driver. Supabase and the integration write
 * `sslmode=require`, which this driver reads as "verify the certificate
 * against public CAs", which Supabase's pooler certificate isn't issued by.
 * `uselibpqcompat=true` gives Postgres's standard meaning instead: encrypted,
 * certificate not verified (what psql and Prisma's own engine do).
 */
export function pgConnectionString(url: string) {
  if (!/[?&]sslmode=(require|prefer)\b/.test(url) || /[?&]uselibpqcompat=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}uselibpqcompat=true`;
}
