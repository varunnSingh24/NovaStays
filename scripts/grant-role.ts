/**
 * Grant an admin role:  npm run admin:grant -- owner@example.com OWNER
 *                       npm run admin:grant -- manager@example.com MANAGER
 *                       npm run admin:grant -- someone@example.com GUEST    (revoke)
 *
 * Creates the Supabase Auth user if it doesn't exist (email pre-confirmed, no
 * password: sign-in is by emailed code), then sets the role on their Profile.
 * An OWNER is asked to set up an authenticator app on first sign-in.
 * Every change is written to the audit log.
 */
import "./load-env";
import { PrismaPg } from "@prisma/adapter-pg";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { PrismaClient } from "../src/generated/prisma/client";
import { pgConnectionString } from "../src/lib/env-aliases";

const ROLES = ["OWNER", "MANAGER", "GUEST"] as const;
type GrantRole = (typeof ROLES)[number];

async function findOrCreateUser(supabase: SupabaseClient, email: string) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return { user: hit, created: false };
    if (data.users.length < 200) break;
  }
  const { data, error } = await supabase.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("createUser returned no user");
  return { user: data.user, created: true };
}

async function main() {
  const [rawEmail, rawRole] = process.argv.slice(2);
  const email = rawEmail?.trim().toLowerCase();
  const role = rawRole?.toUpperCase() as GrantRole;
  if (!email || !email.includes("@") || !ROLES.includes(role)) {
    console.error("Usage: npm run admin:grant -- <email> <OWNER|MANAGER|GUEST>");
    process.exit(2);
  }
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: secret, DATABASE_URL: dbUrl } = process.env;
  if (!url || !secret || !dbUrl) throw new Error("Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and DATABASE_URL in .env.local / .env");

  const supabase = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: pgConnectionString(dbUrl) }) });

  try {
    const { user, created } = await findOrCreateUser(supabase, email);
    const before = await prisma.profile.findUnique({ where: { id: user.id } });
    const after = await prisma.profile.upsert({
      where: { id: user.id },
      create: { id: user.id, email, role, mfaRequired: role === "OWNER" },
      update: { role, mfaRequired: role === "OWNER" },
    });
    await prisma.auditLog.create({
      data: {
        action: "staff.grant",
        entityType: "Profile",
        entityId: user.id,
        before: before ? { role: before.role } : undefined,
        after: { role: after.role, via: "cli" },
      },
    });
    console.log(`${created ? "Created" : "Found"} ${email} → role ${after.role}${role === "OWNER" ? " (authenticator app set-up on first sign-in)" : ""}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
