import { describe, expect, it } from "vitest";
import { scrubEvent, scrubText, scrubUrl } from "@/features/monitoring/scrub";

describe("scrubText", () => {
  it("removes emails, Indian and international phone numbers, tokens", () => {
    expect(scrubText("Resend rejected guest.name+1@gmail.com")).toBe("Resend rejected [email]");
    expect(scrubText("WhatsApp to +91 98765 43210 failed")).toBe("WhatsApp to [phone] failed");
    expect(scrubText("to 9876543210 and 09876-543210")).toBe("to [phone] and [phone]");
    expect(scrubText("call +44 20 7946 0958")).toBe("call [phone]");
    expect(scrubText("Authorization: Bearer sk_live_abcdefgh12345")).toBe("Authorization: Bearer [token]");
    expect(scrubText("jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop")).toBe("jwt [token]");
  });

  it("keeps what's useful for debugging", () => {
    expect(scrubText("Booking UNS-2DF8CH: hold expired at 14:05 for ₹18,500")).toBe("Booking UNS-2DF8CH: hold expired at 14:05 for ₹18,500");
    expect(scrubText("Cannot read properties of undefined (reading 'id')")).toBe("Cannot read properties of undefined (reading 'id')");
    expect(scrubText("timeout after 30000 ms, attempt 3 of 5")).toBe("timeout after 30000 ms, attempt 3 of 5");
  });
});

describe("scrubUrl", () => {
  it("hides the calendar feed secret and secret query values", () => {
    expect(scrubUrl("https://urbannova.in/api/ical/abc123secret")).toBe("https://urbannova.in/api/ical/[token]");
    expect(scrubUrl("/account/login?email=a@b.co&next=/account")).toBe("/account/login?email=[filtered]&next=/account");
    expect(scrubUrl("/stay?from=2027-01-13&to=2027-01-17&guests=2")).toBe("/stay?from=2027-01-13&to=2027-01-17&guests=2");
    expect(scrubUrl("/checkout/UNS-2DF8CH#pay")).toBe("/checkout/UNS-2DF8CH");
  });
});

describe("scrubEvent", () => {
  it("strips the request down to page and browser, and drops the user", () => {
    const e = scrubEvent({
      user: { email: "x@y.co", ip_address: "1.2.3.4" },
      message: "failed for x@y.co",
      request: {
        url: "https://urbannova.in/api/ical/s3cr3t?token=t",
        query_string: "token=abc&guests=2",
        cookies: { uns_hold: "secret" },
        data: { phone: "+919800000001" },
        headers: { cookie: "a=b", authorization: "Bearer x", "user-agent": "Mobile Safari", referer: "https://urbannova.in/account/login?email=a@b.co" },
      },
      exception: { values: [{ value: "Invalid phone 9800000001" }] },
      breadcrumbs: [{ message: "fetch", data: { url: "/api/ical/zzz", body: "guest a@b.co" } }],
      extra: { lastError: "Resend: 422 to a@b.co", apiKey: "re_123", nested: { token: "t", note: "call 9800000001" } },
    });
    expect(e.user).toBeUndefined();
    expect(e.message).toBe("failed for [email]");
    expect(e.request).toEqual({
      url: "https://urbannova.in/api/ical/[token]?token=[filtered]",
      query_string: "token=[filtered]&guests=2",
      headers: { "user-agent": "Mobile Safari", referer: "https://urbannova.in/account/login?email=[filtered]" },
    });
    expect(e.exception!.values![0].value).toBe("Invalid phone [phone]");
    expect(e.breadcrumbs![0].data).toEqual({ url: "/api/ical/[token]", body: "guest [email]" });
    expect(e.extra).toEqual({ lastError: "Resend: 422 to [email]", apiKey: "[filtered]", nested: { token: "[filtered]", note: "call [phone]" } });
  });

  it("hides the calendar feed secret in the context Next.js adds", () => {
    const e = scrubEvent({ contexts: { nextjs: { request_path: "/api/ical/s3cr3tfeed?x=1", router_path: "/api/ical/[token]", route_type: "route" } } });
    expect(e.contexts).toEqual({ nextjs: { request_path: "/api/ical/[token]?x=1", router_path: "/api/ical/[token]", route_type: "route" } });
  });
});
