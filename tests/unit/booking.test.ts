/**
 * Phase 5 pure logic: guest details rules, file sniffing, offer codes,
 * booking codes, PII encryption, signed values, state machine.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { bookingCode, isBookingCode } from "@/features/booking/codes";
import { couponProblem, normaliseCode, type CouponRow } from "@/features/booking/coupons";
import { detailsMissing, detailsSchema, formCSchema, missingDocuments, sniffMime } from "@/features/booking/details";
import { canTransition, fromStates } from "@/features/booking/state-machine";
import { decryptPII, encryptPII, sign, unsign } from "@/lib/crypto";

describe("documents required", () => {
  it("Indian guests: any one government photo ID (a visa alone doesn't count)", () => {
    expect(missingDocuments("IN", [])).toEqual(["A government photo ID"]);
    expect(missingDocuments("IN", ["AADHAAR_MASKED"])).toEqual([]);
    expect(missingDocuments("IN", ["DRIVING_LICENCE"])).toEqual([]);
    expect(missingDocuments("IN", ["VISA"])).toEqual(["A government photo ID"]);
  });
  it("foreign nationals: passport photo page and visa", () => {
    expect(missingDocuments("GB", [])).toEqual(["Passport (photo page)", "Visa"]);
    expect(missingDocuments("GB", ["PASSPORT_BIO"])).toEqual(["Visa"]);
    expect(missingDocuments("GB", ["PASSPORT_BIO", "VISA"])).toEqual([]);
    expect(missingDocuments("GB", ["AADHAAR_MASKED", "VISA"])).toEqual(["Passport (photo page)"]);
  });
});

describe("details complete", () => {
  const base = {
    guest: { signedIn: true, fullName: "A Guest", email: "a@b.test", phone: "+919876543210", phoneVerified: true, addressLine: "1 Road", city: "Pune", postalCode: "411001", country: "IN", nationality: "IN" },
    documents: [{ kind: "AADHAAR_MASKED" }],
    idConsent: true,
    hasFormC: false,
  };
  it("lists exactly what's missing, in order", () => {
    expect(detailsMissing(base)).toEqual([]);
    expect(detailsMissing({ ...base, guest: { ...base.guest, signedIn: false } })).toEqual(["Sign in"]);
    expect(detailsMissing({ ...base, guest: { ...base.guest, phoneVerified: false }, idConsent: false })).toEqual(["A verified phone number", "Consent to keep your ID for the stay"]);
    expect(detailsMissing({ ...base, guest: { ...base.guest, nationality: "US" }, documents: [{ kind: "PASSPORT_BIO" }, { kind: "VISA" }] })).toEqual(["Form C details"]);
  });
});

describe("form validation", () => {
  const good = { fullName: "A Guest", email: "a@b.test", phone: "+919876543210", addressLine: "1 Road", city: "Pune", state: "", postalCode: "411001", country: "IN", nationality: "IN", arrivalTime: null, specialRequests: "", idConsent: true as const };
  it("accepts a complete form and normalises empty optionals", () => {
    const r = detailsSchema.parse(good);
    expect(r.state).toBeNull();
    expect(r.specialRequests).toBeNull();
  });
  it("stores phones as E.164 (local Indian formats accepted) and needs explicit consent", () => {
    expect(detailsSchema.parse({ ...good, phone: "98765 43210" }).phone).toBe("+919876543210");
    expect(detailsSchema.safeParse({ ...good, phone: "12345" }).success).toBe(false);
    expect(detailsSchema.safeParse({ ...good, idConsent: false }).success).toBe(false);
  });
  it("Form C: passport number shape and dates", () => {
    const fc = { surname: "Guest", givenName: "T", gender: "F", dateOfBirth: "1990-01-01", passportNumber: "K1234567", passportPlaceIssue: "London", passportIssueDate: "2020-01-01", passportExpiry: "2030-01-01", visaNumber: "", visaType: "", visaPlaceIssue: "", visaIssueDate: null, visaExpiry: null, arrivedFrom: "London", arrivalInIndia: "2027-01-01", portOfArrival: "", nextDestination: "", purposeOfVisit: "Tourism", permanentAddress: "1 Street", contactInIndia: "" };
    expect(formCSchema.parse(fc).visaNumber).toBeNull();
    expect(formCSchema.safeParse({ ...fc, passportNumber: "K-12 34" }).success).toBe(false);
    expect(formCSchema.safeParse({ ...fc, dateOfBirth: "01/01/1990" }).success).toBe(false);
  });
});

describe("file type from the bytes", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...Array(16).fill(0)].slice(0, 16));
  const text = (s: string, at = 0) => { const a = new Uint8Array(16); [...s].forEach((ch, i) => (a[at + i] = ch.charCodeAt(0))); return a; };
  it("recognises JPEG, PNG, WebP, PDF and HEIC", () => {
    expect(sniffMime(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    const webp = text("RIFF"); webp.set(text("WEBP").slice(0, 4), 8);
    expect(sniffMime(webp)).toBe("image/webp");
    expect(sniffMime(text("%PDF-1.7"))).toBe("application/pdf");
    const heic = new Uint8Array(16); heic.set(text("ftypheic").slice(0, 8), 4);
    expect(sniffMime(heic)).toBe("image/heic");
  });
  it("rejects anything else, whatever it's called", () => {
    expect(sniffMime(text("not really a jpeg"))).toBeNull();
    expect(sniffMime(text("<svg xmlns="))).toBeNull();
    expect(sniffMime(bytes(0x4d, 0x5a))).toBeNull(); // .exe
  });
});

describe("offer codes", () => {
  const c: CouponRow = { code: "QUIET10", active: true, validFrom: new Date("2027-01-01"), validTo: new Date("2027-03-31T23:59:59Z"), maxRedemptions: 50, perGuestLimit: 1, unitIds: [] };
  const ctx = { now: new Date("2027-02-01"), unitId: "u1", redemptions: 0, guestRedemptions: 0 };
  it("applies when every rule holds", () => expect(couponProblem(c, ctx)).toBeNull());
  it("explains each refusal", () => {
    expect(couponProblem(null, ctx)).toBe("That code isn't valid.");
    expect(couponProblem({ ...c, active: false }, ctx)).toBe("That code isn't valid.");
    expect(couponProblem(c, { ...ctx, now: new Date("2026-12-31") })).toBe("That code isn't active yet.");
    expect(couponProblem(c, { ...ctx, now: new Date("2027-04-01") })).toBe("That code has expired.");
    expect(couponProblem({ ...c, unitIds: ["u2"] }, ctx)).toBe("That code doesn't apply to this residence.");
    expect(couponProblem(c, { ...ctx, redemptions: 50 })).toBe("That code has been fully used.");
    expect(couponProblem(c, { ...ctx, guestRedemptions: 1 })).toBe("You've already used that code.");
  });
  it("codes are matched case- and space-insensitively", () => expect(normaliseCode(" quiet 10 ")).toBe("QUIET10"));
});

describe("booking codes", () => {
  it("look like UNS-XXXXXX with no look-alike characters", () => {
    const codes = Array.from({ length: 500 }, bookingCode);
    expect(codes.every(isBookingCode)).toBe(true);
    expect(codes.join("")).not.toMatch(/[01OIL]/);
    expect(new Set(codes).size).toBe(500);
    expect(isBookingCode("UNS-ABC10O")).toBe(false);
  });
});

describe("PII encryption and signed values", () => {
  const key = randomBytes(32);
  it("round-trips, and each encryption is different", () => {
    const a = encryptPII("K1234567", key);
    expect(a).toMatch(/^v1\./);
    expect(a).not.toContain("K1234567");
    expect(encryptPII("K1234567", key)).not.toBe(a);
    expect(decryptPII(a, key)).toBe("K1234567");
  });
  it("detects tampering and wrong keys", () => {
    const a = encryptPII("K1234567", key);
    const [v, iv, tag, data] = a.split(".");
    const flipped = Buffer.from(data, "base64url");
    flipped[0] ^= 1;
    expect(() => decryptPII([v, iv, tag, flipped.toString("base64url")].join("."), key)).toThrow();
    expect(() => decryptPII(a, randomBytes(32))).toThrow();
  });
  it("signed cookies: valid only with the right secret and unmodified value", () => {
    const s = sign("booking_123", "secret-a");
    expect(unsign(s, "secret-a")).toBe("booking_123");
    expect(unsign(s, "secret-b")).toBeNull();
    expect(unsign(s.replace("booking_123", "booking_124"), "secret-a")).toBeNull();
    expect(unsign(undefined, "secret-a")).toBeNull();
    expect(unsign("garbage", "secret-a")).toBeNull();
  });
});

describe("state machine", () => {
  it("documents every allowed move", () => {
    expect(canTransition("HELD", "CONFIRMED")).toBe(true);
    expect(canTransition("HELD", "EXPIRED")).toBe(true);
    expect(canTransition("EXPIRED", "CONFIRMED")).toBe(true); // late payment, dates still free (Phase 6)
    expect(canTransition("CONFIRMED", "EXPIRED")).toBe(false);
    expect(canTransition("COMPLETED", "CANCELLED")).toBe(false);
    expect(canTransition("REFUNDED", "CONFIRMED")).toBe(false);
    expect(fromStates("CONFIRMED").sort()).toEqual(["CANCELLED", "EXPIRED", "HELD"]);
  });
});
