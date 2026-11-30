import "server-only";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { supabaseServer } from "@/lib/supabase/server";
import { can, evaluateAdminAccess, redirectFor, type AdminAction, type AdminAccessDecision, type Aal, type Role } from "./access";

export type SessionUser = { id: string; email: string | null; phone: string | null; aal: Aal };
export type AdminContext = SessionUser & { role: "OWNER" | "MANAGER"; displayName: string | null };

/** The verified signed-in user, or null. Never trust anything else for identity. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return {
    id: claims.sub,
    email: (claims.email as string | undefined) || null,
    phone: (claims.phone as string | undefined) || null,
    aal: claims.aal === "aal2" ? "aal2" : "aal1",
  };
}

type Resolved = { user: SessionUser | null; role: Role | null; displayName: string | null; decision: AdminAccessDecision | null };

async function resolveAdmin(required: "OWNER" | "MANAGER"): Promise<Resolved> {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return { user: null, role: null, displayName: null, decision: null };

  const user: SessionUser = {
    id: claims.sub,
    email: (claims.email as string | undefined) || null,
    phone: (claims.phone as string | undefined) || null,
    aal: claims.aal === "aal2" ? "aal2" : "aal1", // from the verified token
  };

  const [{ data: authUser, error }, profile] = await Promise.all([
    // Enrolled factors come from the auth server, never from the session cookie.
    // The cookie's copy of the user is unverified: editing it to list no factors
    // must not let anyone skip their MFA challenge.
    supabase.auth.getUser(),
    // Role is read from the database on every call. It's never taken from the client or JWT.
    db.profile.findUnique({ where: { id: user.id }, select: { role: true, displayName: true } }),
  ]);
  if (error || !authUser.user || authUser.user.id !== user.id) {
    return { user: null, role: null, displayName: null, decision: null };
  }
  const hasVerifiedFactor = (authUser.user.factors ?? []).some((f) => f.status === "verified");

  const decision = evaluateAdminAccess({
    role: profile?.role ?? null,
    currentAal: user.aal,
    nextAal: hasVerifiedFactor ? "aal2" : "aal1",
    required,
  });
  return { user, role: profile?.role ?? null, displayName: profile?.displayName ?? null, decision };
}

/**
 * For admin pages and layouts: returns the admin or redirects
 * (login, MFA enrol, MFA challenge).
 */
export async function requireAdmin(opts: { role?: "OWNER" | "MANAGER" } = {}): Promise<AdminContext> {
  const { user, role, displayName, decision } = await resolveAdmin(opts.role ?? "MANAGER");
  if (!user || !decision) redirect("/admin/login");
  if (!decision.ok) redirect(redirectFor(decision));
  return { ...user, role: role as "OWNER" | "MANAGER", displayName };
}

export class AuthError extends Error {
  constructor(
    public status: 401 | 403,
    public code: string,
  ) {
    super(code);
  }
}

/**
 * For Server Functions and route handlers: throws AuthError (401 or 403) and
 * never redirects. Pass the action to enforce OWNER-only operations.
 */
export async function assertAdmin(action?: AdminAction): Promise<AdminContext> {
  const { user, role, displayName, decision } = await resolveAdmin("MANAGER");
  if (!user || !decision) throw new AuthError(401, "NO_SESSION");
  if (!decision.ok) throw new AuthError(decision.reason === "NOT_ADMIN" ? 403 : 401, decision.reason);
  if (action && !can(role, action)) throw new AuthError(403, "ROLE_TOO_LOW");
  return { ...user, role: role as "OWNER" | "MANAGER", displayName };
}

/** Route-handler wrapper: turns AuthError into a JSON 401/403. */
export function withAdmin<T extends unknown[]>(
  action: AdminAction | undefined,
  handler: (admin: AdminContext, ...args: T) => Promise<Response>,
) {
  return async (...args: T): Promise<Response> => {
    try {
      const admin = await assertAdmin(action);
      return await handler(admin, ...args);
    } catch (e) {
      if (e instanceof AuthError) return Response.json({ error: e.code }, { status: e.status });
      throw e;
    }
  };
}

/**
 * Guests: make sure a Profile row exists for the signed-in user (role GUEST).
 * Never downgrades or upgrades an existing role.
 */
export async function requireGuest(): Promise<SessionUser & { role: Role }> {
  const user = await getSessionUser();
  if (!user) redirect("/account/login");
  const profile = await db.profile.upsert({
    where: { id: user.id },
    create: { id: user.id, role: "GUEST", email: user.email, phone: user.phone },
    update: { lastSeenAt: new Date() },
    select: { role: true },
  });
  return { ...user, role: profile.role };
}
