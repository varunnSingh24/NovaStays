import { describe, expect, it } from "vitest";
import { afterSignIn, loginPageFor } from "@/features/auth/sign-in-link";

describe("sign-in link: where to go afterwards", () => {
  it("keeps paths on this site", () => {
    expect(afterSignIn("/stay")).toBe("/stay");
    expect(afterSignIn("/admin/properties?tab=photos")).toBe("/admin/properties?tab=photos");
  });

  it("never sends anyone to another site", () => {
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "evil.example", "", null, undefined]) {
      expect(afterSignIn(bad)).toBe("/account");
    }
  });

  it("sends a failed link back to the right login page", () => {
    expect(loginPageFor("/admin")).toBe("/admin/login");
    expect(loginPageFor("/admin/bookings")).toBe("/admin/login");
    expect(loginPageFor("/account")).toBe("/account/login");
    expect(loginPageFor("/checkout/UNS-ABC123")).toBe("/account/login");
  });
});
