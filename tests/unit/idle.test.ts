import { describe, expect, it } from "vitest";
import { checkSeen, signSeen } from "@/features/auth/idle";

const SECRET = "a".repeat(48);
const USER = "6f1d2c1e-0000-4000-8000-000000000001";
const MIN = 60_000;

describe("admin idle cookie", () => {
  it("accepts a fresh cookie for the same user", async () => {
    const v = await signSeen(SECRET, USER, 1_000_000);
    expect(await checkSeen(SECRET, v, USER, 1_000_000 + 5 * MIN, 30 * MIN)).toEqual({ valid: true, idleMs: 5 * MIN });
  });

  it("expires after the idle limit", async () => {
    const v = await signSeen(SECRET, USER, 1_000_000);
    expect(await checkSeen(SECRET, v, USER, 1_000_000 + 31 * MIN, 30 * MIN)).toEqual({ valid: false, reason: "expired" });
  });

  it("rejects a tampered timestamp", async () => {
    const v = await signSeen(SECRET, USER, 1_000_000);
    const sig = v.slice(v.lastIndexOf(".") + 1);
    const forged = `${USER}.${Date.now()}.${sig}`; // fresh timestamp, old signature
    expect(await checkSeen(SECRET, forged, USER, Date.now(), 30 * MIN)).toEqual({ valid: false, reason: "forged" });
  });

  it("rejects a cookie signed with another secret", async () => {
    const v = await signSeen("b".repeat(48), USER, 1_000_000);
    expect(await checkSeen(SECRET, v, USER, 1_000_000, 30 * MIN)).toEqual({ valid: false, reason: "forged" });
  });

  it("rejects a valid cookie that belongs to a different user", async () => {
    const v = await signSeen(SECRET, "someone-else", 1_000_000);
    expect(await checkSeen(SECRET, v, USER, 1_000_000, 30 * MIN)).toEqual({ valid: false, reason: "other-user" });
  });

  it("reports a missing cookie separately (first request after sign-in)", async () => {
    expect(await checkSeen(SECRET, undefined, USER, 0, 30 * MIN)).toEqual({ valid: false, reason: "missing" });
  });
});
