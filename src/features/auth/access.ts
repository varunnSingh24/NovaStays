/**
 * Admin access rules: pure functions, no I/O, unit-tested in tests/unit/access.test.ts.
 *
 * The rules:
 *   • Only OWNER and MANAGER profiles can enter /admin. GUEST never can.
 *   • OWNER must have a TOTP factor enrolled AND have passed it this session (aal2).
 *   • MANAGER may use MFA. It isn't mandatory, but if a factor is enrolled it must be passed.
 *   • Some actions are OWNER-only. The server checks this on every call; hiding
 *     buttons in the UI is a courtesy, not the control.
 */

export type Role = "OWNER" | "MANAGER" | "GUEST";
export type Aal = "aal1" | "aal2";

export type AdminAccessInput = {
  /** null = no Profile row yet (signed in, never granted a role). */
  role: Role | null;
  currentAal: Aal;
  /** What the account could reach: "aal2" means a verified factor is enrolled. */
  nextAal: Aal;
  /** Minimum role the route or action needs. */
  required?: "OWNER" | "MANAGER";
};

export type AdminAccessDecision =
  | { ok: true }
  | { ok: false; reason: "NOT_ADMIN" }
  | { ok: false; reason: "MFA_ENROLL_REQUIRED" }
  | { ok: false; reason: "MFA_CHALLENGE_REQUIRED" }
  | { ok: false; reason: "ROLE_TOO_LOW" };

const rank: Record<Role, number> = { GUEST: 0, MANAGER: 1, OWNER: 2 };

export function evaluateAdminAccess({ role, currentAal, nextAal, required = "MANAGER" }: AdminAccessInput): AdminAccessDecision {
  if (role !== "OWNER" && role !== "MANAGER") return { ok: false, reason: "NOT_ADMIN" };

  if (role === "OWNER" && nextAal !== "aal2") return { ok: false, reason: "MFA_ENROLL_REQUIRED" };
  if (nextAal === "aal2" && currentAal !== "aal2") return { ok: false, reason: "MFA_CHALLENGE_REQUIRED" };

  if (rank[role] < rank[required]) return { ok: false, reason: "ROLE_TOO_LOW" };
  return { ok: true };
}

/** Where a page should send someone who fails the check. */
export function redirectFor(decision: Exclude<AdminAccessDecision, { ok: true }>): string {
  switch (decision.reason) {
    case "MFA_ENROLL_REQUIRED":
      return "/admin/mfa?step=enroll";
    case "MFA_CHALLENGE_REQUIRED":
      return "/admin/mfa";
    case "ROLE_TOO_LOW":
      return "/admin?denied=1";
    case "NOT_ADMIN":
      return "/admin/login?error=not-admin";
  }
}

/**
 * Actions a MANAGER may not take (brief §8: "no rates, refunds, or deleting").
 * Anything not listed is open to both roles.
 */
export const OWNER_ONLY_ACTIONS = [
  "rates.edit",
  "channels.edit",
  "reports.view",
  "audit.view",
  "coupons.edit",
  "refunds.issue",
  "units.delete",
  "units.purge",
  "photos.delete",
  "bookings.delete",
  "settings.edit",
  "staff.manage",
] as const;

export type AdminAction = (typeof OWNER_ONLY_ACTIONS)[number] | (string & {});

export function can(role: Role | null, action: AdminAction): boolean {
  if (role !== "OWNER" && role !== "MANAGER") return false;
  if (role === "OWNER") return true;
  return !(OWNER_ONLY_ACTIONS as readonly string[]).includes(action);
}
