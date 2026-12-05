/**
 * What leaves the site in an error report. Sentry gets enough to find and fix a
 * bug (the error, where it happened, the page, the browser), never a guest's
 * personal details: emails, phone numbers, cookies, request bodies, secret
 * links. Runs as `beforeSend` on the server, edge and browser SDKs.
 *
 * Pure, so it's unit-tested (tests/unit/monitoring-scrub.test.ts).
 */

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Indian mobiles (+91 / 0 / bare 10 digits starting 6–9), with or without spaces and dashes,
// and any other international number written with a leading +.
const PHONE = /(?<!\d)(?:(?:\+|00)91[\s-]?|0)?[6-9](?:[\s-]?\d){9}(?!\d)|\+\d[\d\s-]{7,15}\d/g;
// Bearer tokens and long opaque secrets (JWTs, API keys) that end up in messages.
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/g;
const JWT = /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g;

/** Query parameters whose values are never sent. */
const SECRET_PARAMS = /^(token|code|otp|key|secret|signature|sig|email|phone|access_token|refresh_token|razorpay_signature|razorpay_payment_id|password)$/i;

export function scrubText(s: string): string {
  return s.replace(JWT, "[token]").replace(BEARER, "$1 [token]").replace(EMAIL, "[email]").replace(PHONE, "[phone]");
}

/** Secret path segments become placeholders; secret query values are dropped. */
export function scrubUrl(raw: string): string {
  let url: URL;
  const relative = !/^[a-z][a-z0-9+.-]*:/i.test(raw);
  try {
    url = new URL(raw, "http://relative.invalid");
  } catch {
    return scrubText(raw);
  }
  // Calendar feed links carry their secret in the path.
  url.pathname = url.pathname.replace(/^\/api\/ical\/[^/]+/, "/api/ical/[token]");
  for (const k of [...url.searchParams.keys()]) if (SECRET_PARAMS.test(k)) url.searchParams.set(k, "[filtered]");
  url.hash = "";
  const out = relative ? `${url.pathname}${url.search}` : url.toString();
  return scrubText(decodeURIComponent(out.replace(/%5Bfiltered%5D/g, "[filtered]").replace(/%5Btoken%5D/g, "[token]")));
}

function scrubQuery(q: unknown): string | undefined {
  if (typeof q !== "string" || !q) return undefined;
  return scrubUrl(`/?${q.replace(/^\?/, "")}`).replace(/^\/\?/, "");
}

/** Strings anywhere in a small object, a few levels deep. */
function scrubDeep<T>(v: T, depth = 0): T {
  // Paths and links anywhere (e.g. the request path Next.js adds to the context) get the URL treatment.
  if (typeof v === "string") return (/^(\/|https?:\/\/)/.test(v) ? scrubUrl(v) : scrubText(v)) as T;
  if (depth > 4 || v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((x) => scrubDeep(x, depth + 1)) as T;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) out[k] = /cookie|authoriz|password|secret|token|key/i.test(k) ? "[filtered]" : scrubDeep(x, depth + 1);
  return out as T;
}

/** The parts of a Sentry event this touches (structurally, so it works for every SDK's event type). */
type ScrubbableEvent = {
  message?: string;
  user?: unknown;
  request?: { url?: string; query_string?: unknown; cookies?: unknown; data?: unknown; headers?: Record<string, string>; env?: unknown };
  exception?: { values?: { value?: string }[] };
  breadcrumbs?: { message?: string; data?: Record<string, unknown> }[];
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  tags?: Record<string, unknown>;
  transaction?: string;
};

/** Headers worth keeping: they say which browser and page, nothing about who. */
const KEEP_HEADERS = /^(user-agent|referer|content-type|accept-language|x-vercel-id|sec-ch-ua(-mobile|-platform)?)$/i;

export function scrubEvent<E extends ScrubbableEvent>(event: E): E {
  delete event.user;
  if (event.message) event.message = scrubText(event.message);
  if (event.transaction) event.transaction = scrubUrl(event.transaction);
  for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = scrubText(ex.value);

  const req = event.request;
  if (req) {
    delete req.cookies;
    delete req.data;
    delete req.env;
    if (req.url) req.url = scrubUrl(req.url);
    req.query_string = scrubQuery(req.query_string);
    if (req.headers) {
      const kept: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) if (KEEP_HEADERS.test(k)) kept[k] = /referer/i.test(k) ? scrubUrl(v) : v;
      req.headers = kept;
    }
  }

  for (const b of event.breadcrumbs ?? []) {
    if (b.message) b.message = scrubText(b.message);
    if (b.data) {
      for (const k of ["url", "from", "to"]) if (typeof b.data[k] === "string") b.data[k] = scrubUrl(b.data[k] as string);
      b.data = scrubDeep(b.data);
    }
  }
  if (event.extra) event.extra = scrubDeep(event.extra);
  if (event.contexts) event.contexts = scrubDeep(event.contexts);
  if (event.tags) event.tags = scrubDeep(event.tags);
  return event;
}
