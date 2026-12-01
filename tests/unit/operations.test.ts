/**
 * Phase 7 pure logic: iCal export/import, credit-note amounts and numbers,
 * CSV safety, and which admin actions are owner-only.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));
const { buildIcs, parseIcs } = await import("@/features/ops/ical-format");
const { creditNoteAmounts, creditNoteNumber } = await import("@/features/invoices/credit-note-math");
const { toCsv } = await import("@/features/ops/reports");
const { can } = await import("@/features/auth/access");

describe("iCal", () => {
  it("exports all-day busy dates with no guest details, and reads them back", () => {
    const ics = buildIcs("The Atelier · Urban Nova Stays", [
      { uid: "bk1@urbannova-booking", start: "2027-05-01", end: "2027-05-04", summary: "Reserved" },
      { uid: "bl1@urbannova-block", start: "2027-06-10", end: "2027-06-11" },
    ], new Date("2027-01-01T00:00:00Z"));
    expect(ics).toContain("DTSTART;VALUE=DATE:20270501\r\nDTEND;VALUE=DATE:20270504");
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    expect(ics).toContain("X-WR-CALNAME:The Atelier · Urban Nova Stays");
    expect(parseIcs(ics)).toEqual([
      { uid: "bk1@urbannova-booking", start: "2027-05-01", end: "2027-05-04", summary: "Reserved" },
      { uid: "bl1@urbannova-block", start: "2027-06-10", end: "2027-06-11", summary: "Not available" },
    ]);
  });
  it("reads other channels' quirks: folded lines, date-times, missing DTEND, cancelled events, escapes", () => {
    const airbnb = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "DTSTAMP:20270101T000000Z",
      "DTSTART;VALUE=DATE:20270710",
      "DTEND;VALUE=DATE:20270713",
      "UID:1418fb94e984-d4c2e2c8d7f6d3c0a3b5c3e2b0f1@airbnb.c",
      " om",
      "SUMMARY:Reserved\\, thanks",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "DTSTART:20270801T140000Z",
      "UID:single-night",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "DTSTART;VALUE=DATE:20270901",
      "DTEND;VALUE=DATE:20270905",
      "STATUS:CANCELLED",
      "UID:gone",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    expect(parseIcs(airbnb)).toEqual([
      { uid: "1418fb94e984-d4c2e2c8d7f6d3c0a3b5c3e2b0f1@airbnb.com", start: "2027-07-10", end: "2027-07-13", summary: "Reserved, thanks" },
      { uid: "single-night", start: "2027-08-01", end: "2027-08-02", summary: undefined },
    ]);
  });
});

describe("credit notes", () => {
  const invoice = { taxablePaise: 5_700_000, taxPaise: 1_026_000 }; // ₹57,000 + 18%
  it("a full refund reverses the invoice exactly", () => {
    expect(creditNoteAmounts(invoice, 6_726_000)).toEqual({ taxablePaise: 5_700_000, cgstPaise: 513_000, sgstPaise: 513_000, totalPaise: 6_726_000 });
  });
  it("a partial refund reverses its share, and the parts always add up", () => {
    for (const amount of [1, 99, 3_363_000, 1_234_567, 6_725_999]) {
      const c = creditNoteAmounts(invoice, amount)!;
      expect(c.taxablePaise + c.cgstPaise + c.sgstPaise).toBe(amount);
      expect(Math.abs(c.cgstPaise - c.sgstPaise)).toBeLessThanOrEqual(1);
    }
    expect(creditNoteAmounts(invoice, 3_363_000)).toEqual({ taxablePaise: 2_850_000, cgstPaise: 256_500, sgstPaise: 256_500, totalPaise: 3_363_000 });
  });
  it("never more than the invoice; nothing for nothing", () => {
    expect(creditNoteAmounts(invoice, 9_999_999)!.totalPaise).toBe(6_726_000);
    expect(creditNoteAmounts(invoice, 0)).toBeNull();
  });
  it("own series per financial year", () => expect(creditNoteNumber("UNS", "2026-27", 7)).toBe("UNS/CN/2026-27/000007"));
});

describe("CSV", () => {
  it("quotes what needs quoting and neutralises spreadsheet formulas in guest-typed text", () => {
    const csv = toCsv([["Guest", "Note"], ['Rao, "Asha"', "=HYPERLINK(\"http://x\")"], ["-2+3", 5]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"Rao, ""Asha"""');
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain("'-2+3,5");
  });
});

describe("owner-only operations", () => {
  it("managers run the day; money, prices and channels stay with the owner", () => {
    for (const a of ["bookings.checkin", "bookings.checkout", "bookings.create", "bookings.notes", "bookings.formc", "blocks.edit"]) expect(can("MANAGER", a)).toBe(true);
    for (const a of ["refunds.issue", "rates.edit", "coupons.edit", "settings.edit", "channels.edit", "reports.view", "audit.view"]) {
      expect(can("MANAGER", a)).toBe(false);
      expect(can("OWNER", a)).toBe(true);
    }
  });
});
