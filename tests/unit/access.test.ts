import { describe, expect, it } from "vitest";
import { can, evaluateAdminAccess, redirectFor, type Aal, type Role } from "@/features/auth/access";

const check = (role: Role | null, currentAal: Aal, nextAal: Aal, required?: "OWNER" | "MANAGER") =>
  evaluateAdminAccess({ role, currentAal, nextAal, required });

describe("evaluateAdminAccess", () => {
  it("keeps guests and role-less users out entirely", () => {
    expect(check(null, "aal2", "aal2")).toEqual({ ok: false, reason: "NOT_ADMIN" });
    expect(check("GUEST", "aal2", "aal2")).toEqual({ ok: false, reason: "NOT_ADMIN" });
  });

  it("forces an OWNER without an authenticator to enrol", () => {
    expect(check("OWNER", "aal1", "aal1")).toEqual({ ok: false, reason: "MFA_ENROLL_REQUIRED" });
  });

  it("forces an OWNER with an authenticator to pass it this session", () => {
    expect(check("OWNER", "aal1", "aal2")).toEqual({ ok: false, reason: "MFA_CHALLENGE_REQUIRED" });
    expect(check("OWNER", "aal2", "aal2")).toEqual({ ok: true });
  });

  it("lets a MANAGER in without MFA, but requires it once they've enrolled", () => {
    expect(check("MANAGER", "aal1", "aal1")).toEqual({ ok: true });
    expect(check("MANAGER", "aal1", "aal2")).toEqual({ ok: false, reason: "MFA_CHALLENGE_REQUIRED" });
    expect(check("MANAGER", "aal2", "aal2")).toEqual({ ok: true });
  });

  it("enforces OWNER-only routes", () => {
    expect(check("MANAGER", "aal2", "aal2", "OWNER")).toEqual({ ok: false, reason: "ROLE_TOO_LOW" });
    expect(check("OWNER", "aal2", "aal2", "OWNER")).toEqual({ ok: true });
  });

  it("checks MFA before role, so an owner is never told they lack a role", () => {
    expect(check("OWNER", "aal1", "aal1", "OWNER").ok).toBe(false);
    expect(check("OWNER", "aal1", "aal1", "OWNER")).toMatchObject({ reason: "MFA_ENROLL_REQUIRED" });
  });
});

describe("redirectFor", () => {
  it("routes each failure to the right screen", () => {
    expect(redirectFor({ ok: false, reason: "MFA_ENROLL_REQUIRED" })).toBe("/admin/mfa?step=enroll");
    expect(redirectFor({ ok: false, reason: "MFA_CHALLENGE_REQUIRED" })).toBe("/admin/mfa");
    expect(redirectFor({ ok: false, reason: "NOT_ADMIN" })).toBe("/admin/login?error=not-admin");
    expect(redirectFor({ ok: false, reason: "ROLE_TOO_LOW" })).toBe("/admin?denied=1");
  });
});

describe("can", () => {
  it("lets an OWNER do everything", () => {
    for (const a of ["rates.edit", "refunds.issue", "units.delete", "units.edit", "photos.upload"]) expect(can("OWNER", a)).toBe(true);
  });

  it("blocks a MANAGER from rates, refunds and deleting (brief §8)", () => {
    for (const a of ["rates.edit", "refunds.issue", "units.delete", "units.purge", "photos.delete", "settings.edit"]) {
      expect(can("MANAGER", a)).toBe(false);
    }
  });

  it("lets a MANAGER do day-to-day work", () => {
    for (const a of ["units.edit", "photos.upload", "bookings.view", "calendar.block"]) expect(can("MANAGER", a)).toBe(true);
  });

  it("gives guests and unknown users nothing", () => {
    expect(can("GUEST", "units.edit")).toBe(false);
    expect(can(null, "units.edit")).toBe(false);
  });
});
