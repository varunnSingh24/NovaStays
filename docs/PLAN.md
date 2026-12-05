# Urban Nova Stays: Phase 0 plan

Status: **Phases 0–2 built.** Next.js 16 and WhatsApp OTP were confirmed. The booking-integrity SQL now lives in `prisma/migrations/`.

Companion documents:
- [`docs/MOTION_SPEC.md`](./MOTION_SPEC.md): the scroll experience, chapter by chapter
- [`prisma/schema.prisma`](../prisma/schema.prisma): the full data model (validated with Prisma 7)
- [`prisma/migrations/`](../prisma/migrations/): the rules Prisma can't express are in `*_booking_integrity` and `*_supabase_storage`

---

## 1. What I'd change from the brief, and why

Items marked **⚑ decision** need your answer before the phase in brackets. Everything else is my recommendation, and I'll proceed with it unless you object.

| # | Change | Why |
|---|---|---|
| 1 | **Next.js 16, not 15** ✓ decided | 16 is the current stable line (16.4). Starting a new build on 15 means a migration within a year. What changes in practice: `middleware.ts` becomes `proxy.ts`, Turbopack is the default, and `revalidateTag` takes a cache-life argument. Nothing in the brief depends on 15. |
| 2 | **The no-overlap constraint must also cover `CHECKED_IN` and `COMPLETED`** | The brief's constraint only lists `HELD` and `CONFIRMED`. Checking a guest in would drop their booking out of the constraint and free their nights for someone else. Fixed in the SQL. |
| 3 | **Owner blocks need a database guard too** | An exclusion constraint can't span two tables, so as written, a booking could land on top of a `BlockedDate`. Writes to either table now take the same per-unit lock and check the other table first. I tested this against a race (§5). |
| 4 | **Expired holds are released in the booking transaction itself, not only by cron** | The constraint can't reference `now()`, so a hold that has expired but hasn't been swept yet still blocks its dates. The hold service releases stale overlapping holds in the same transaction, just before inserting the new one. The every-minute cron becomes housekeeping, and correctness doesn't depend on it running. |
| 5 | **Phone OTP: use WhatsApp, not SMS** ✓ decided, built in Phase 1 | Transactional SMS in India requires DLT registration with TRAI: business documents, registered sender IDs and templates, often 1–3 weeks. WhatsApp Cloud API *authentication templates* need no DLT and you're setting up WhatsApp anyway. Supabase's "Send SMS hook" can route its phone OTPs to our endpoint, which sends them through WhatsApp. Email OTP stays the primary login. |
| 6 | **Aadhaar: accept masked Aadhaar only** | The Aadhaar Act restricts storing full Aadhaar numbers. The upload screen will ask for the masked version (first 8 digits hidden), and admins see a reminder. Passport and visa numbers needed for Form C are encrypted in the application (AES-256-GCM) before they reach the database. |
| 7 | **Form C is collected and flagged, not submitted automatically** | FRRO has no public API. Submission happens on indianfrro.gov.in under your registered C-Form account. We collect every field the form needs, show a "Form C pending, due by [arrival + 24 h]" flag, and give you a one-screen copy view to transcribe from. You'll need to register the property on the FRRO portal once, if you haven't already. |
| 8 | **Security deposit: decide how it works** ⚑ decision [Phase 5] | Razorpay can't hold a card authorisation for days (authorised payments auto-void after about 5 days). The options: **(a)** no deposit, but a damage clause in the house rules (most common for direct luxury stays); **(b)** collect it with the booking and refund it through the Refunds API after checkout (the guest sees a 5–7 day refund lag); **(c)** collect it at check-in, outside the site. I recommend (a) or (b). The data model supports all three. |
| 9 | **Cron: Vercel Pro, or Supabase `pg_cron`** ⚑ decision [Phase 5] | On Vercel Hobby, cron runs at most once a day. Every-minute jobs need Pro (about $20/mo, which you'll want anyway for function durations), *or* Supabase `pg_cron` + `pg_net` calling our cron endpoints with a shared secret, which is free. Because of #4, the site stays correct with either. |
| 10 | **A Postgres job queue and outbox for side effects** | Confirming a booking writes the booking, the payment, the invoice number and the "send email/WhatsApp" jobs in **one** transaction. If Resend or Meta is down, the booking still confirms and the message retries. A message can never go out for a booking that didn't commit. Photo processing uses the same queue, with retries and a failure state. No extra vendor is needed. |
| 11 | **Hero depth maps are generated in your browser** | A monocular depth model (Depth Anything V2 Small) runs in the admin panel through Transformers.js and WebGPU, with no server GPU and no extra service. Click "Generate depth", check the preview, accept. Uploading your own depth map still works, and so does having none (fallback described in the motion spec). |
| 12 | **Phone uploads are resumable** | Uploading 20 MB HEICs over 4G at the property will drop connections. Uploads go directly to Supabase Storage over TUS (resumable). They never pass through Vercel, and a dropped connection resumes instead of restarting. Upload is allowed by a Storage policy that only admins match. |
| 13 | **We serve our own image variants; no Next image optimiser** | The pipeline already makes AVIF and WebP at 5 widths. Running them through `next/image` would process every photo twice and cost Vercel image-optimisation fees. A `<NovaImage>` component emits a `<picture>` with `srcset` and the focal point as `object-position`. Variant URLs are versioned and cached forever. |
| 14 | **The neighbourhood map is a pre-baked scene, not live map tiles** | A script fetches building footprints around your address from OpenStreetMap once, simplifies them and stores them. The homepage extrudes them in R3F. That means no Mapbox key, no per-load tile costs, and the look stays fully art-directed. The OSM licence (ODbL) requires an attribution line, which goes in small type. Mobile gets a pre-rendered still with DOM pins. |
| 15 | **Floor plan SVGs follow a simple authoring convention** | An arbitrary architect's SVG won't extrude cleanly into walls. Uploads must have `<g id="walls">` (closed shapes) and `<g id="rooms">` (shapes tagged `data-room="Living"`). The admin validates the file and previews the extrusion before saving. If you send me your plans, I'll trace the first one. |
| 16 | **The preloader must not delay LCP** | A preloader of up to 2.5 s can easily push LCP past 2.5 s. The hero `<img>` is painted underneath from the very first frame and the preloader sits on top as an overlay. It shows only on the first visit, and on mobile it's capped at about 1.2 s. |
| 17 | **Film grain in CSS sitewide, in a shader only on the homepage** | The booking path must load no WebGL. A tiny animated-noise CSS layer gives the same texture everywhere. On the homepage, the grain merges into the WebGL colour pass. |
| 18 | **Hold creation is protected from griefing** | Anyone can click Reserve, so a script could hold all 11 units. Defences: an invisible Cloudflare Turnstile check on hold creation, a limit of one active hold per browser and 3 per IP per hour, and holds released immediately if the guest abandons checkout. |
| 19 | **The doorway mask is flat-topped** | Arches can read as temple or mosque architecture, which you asked to avoid. The doorway is tall and rectangular with softly radiused corners: architectural, not ecclesiastical. |
| 20 | **Auto alt text needs a vision model** ⚑ decision [Phase 2] | "Auto-suggested alt text" needs a model. Option A: Claude via the Anthropic API, a fraction of a rupee per photo, needs an API key. Option B: no key, and suggestions are built from category + room + unit ("Bedroom 1, The Atelier, morning light"). I'll build B first and add A if you want it. |
| 21 | **Rate limiting in Postgres** | One fewer vendor than Upstash, and at 11 units the traffic is tiny. It sits behind an interface, so moving to Redis later is a one-file change. |

---

## 2. Stack (final)

| Area | Choice | Version line | Notes |
|---|---|---|---|
| Framework | Next.js App Router, TypeScript strict | 16.x (see #1) | React 19 |
| Styling | Tailwind CSS | 4.x | Tokens in CSS `@theme`; fonts swappable through `--font-display` / `--font-ui` |
| Fonts | Instrument Serif (display), Geist (UI) | `next/font` | Instrument Serif is OFL, regular + italic, which is all a display face needs |
| Scroll | GSAP + ScrollTrigger, Lenis | gsap 3.15, lenis 1.3 | Lenis driven from GSAP's ticker; off on checkout, account and admin |
| UI motion | GSAP for choreography; the browser's Web Animations API for the dock morph | — | `motion` was dropped in December: 48 kB for one component |
| WebGL | three, @react-three/fiber, drei, custom GLSL | three r187, R3F 9, drei 10 | One `<Canvas>` + drei `<View>` per chapter, see the motion spec |
| DB | Supabase Postgres + Prisma | Prisma 7 (`prisma-client` generator + `@prisma/adapter-pg`) | Transaction pooler for the app, direct connection for migrations |
| Auth | Supabase Auth: email OTP, phone OTP via WhatsApp hook, TOTP MFA | `@supabase/ssr` | `aal2` required on every admin route |
| Storage | Supabase Storage: `photos` (public), `originals` (private), `guest-docs` (private) | | ID documents only through 60-second signed URLs |
| Payments | Razorpay Orders + Standard Checkout + webhooks + Refunds | `razorpay` 2.9 | |
| Email | Resend + React Email | | Also configured as Supabase Auth's SMTP. The default Supabase mailer is limited to a few emails an hour. |
| WhatsApp | Meta WhatsApp Cloud API behind a `MessagingProvider` interface | | Templates must be pre-approved by Meta (list in §8) |
| PDF | `@react-pdf/renderer` | | Invoices and receipts |
| Images | `sharp` + `heic-convert` | sharp 0.35 | sharp's prebuilt binaries can't decode HEIC, so HEIC is converted first |
| Validation | Zod | 4.x | Env, forms, API inputs, webhook payloads, chapter content JSON |
| Tests | Vitest (unit + integration on a real Postgres), Playwright (E2E) | | |
| Hosting | Vercel (Fluid compute, Node runtime for photo and PDF work) | | |
| Bot check | Cloudflare Turnstile | | Hold creation and OTP requests only |

---

## 3. Architecture in one picture

```
 Browser ──────────────────────────────────────────────────────────────────────────
  (site)  homepage: DOM baseline (SSR) ─► motion layer ─► WebGL layer (lazy, tiered)
  (booking) property → checkout → confirmed: DOM only, no three.js, no Lenis
  admin   uploads go directly to Supabase Storage (TUS), never through Vercel
           │
 Vercel (Next.js) ─────────────────────────────────────────────────────────────────
  Server Components read through `features/*` services → Prisma → Postgres
  Route handlers: /api/holds · /api/payments/* · /api/webhooks/razorpay · /api/cron/*
  After a write: revalidateTag('unit:<id>' | 'homepage' | …) → public pages update in seconds
  after(() => runJobs()) kicks the queue right away; cron is the safety net
           │
 Supabase ─────────────────────────────────────────────────────────────────────────
  Postgres: exclusion constraints + calendar guard trigger (correctness)
            Job + Notification tables (outbox), WebhookEvent (idempotency)
  Auth (OTP, MFA)   Storage (3 buckets)   optional pg_cron
           │
 Razorpay · Resend · Meta WhatsApp · Cloudflare Turnstile
```

**What is cached and what isn't.** Unit content, photos, homepage chapters and settings are cached and tagged. They're invalidated on admin save. Availability, prices, holds and anything touching bookings are **never cached**.

---

## 4. Folder structure

```
NovaStays/
├─ src/
│  ├─ app/
│  │  ├─ layout.tsx                   fonts, tokens, <html>
│  │  ├─ (site)/                      public experience shell
│  │  │  ├─ layout.tsx                cursor · grain · booking dock · route curtain · canvas host
│  │  │  ├─ page.tsx                  homepage chapters 00–09 + footer
│  │  │  ├─ residences/[slug]/page.tsx
│  │  │  ├─ stay/page.tsx             availability results (?from=&to=&guests=)
│  │  │  └─ (legal)/{terms,privacy,cancellation-refund,house-rules,contact}/page.tsx
│  │  ├─ (booking)/                   fast lane: no WebGL, no Lenis
│  │  │  ├─ checkout/[bookingId]/page.tsx     steps: stay → details → pay
│  │  │  ├─ confirmed/[code]/page.tsx
│  │  │  └─ account/{login,bookings,bookings/[code]}/page.tsx
│  │  ├─ admin/
│  │  │  ├─ login/ · mfa/
│  │  │  └─ (panel)/{properties,properties/[id]/[tab],brand-photos,homepage,
│  │  │              calendar,bookings,rates,coupons,reviews,reports,audit,settings,trash}/
│  │  ├─ api/
│  │  │  ├─ quote/ · availability/ · holds/ · holds/[id]/release/
│  │  │  ├─ payments/{order,verify}/ · webhooks/razorpay/
│  │  │  ├─ admin/…                   all role-checked server-side
│  │  │  ├─ auth/send-otp-hook/       Supabase phone OTP → WhatsApp
│  │  │  ├─ cron/{expire-holds,run-jobs,reminders,reconcile-payments,purge}/
│  │  │  └─ ical/[token]/route.ts
│  │  ├─ sitemap.ts · robots.ts · opengraph-image per unit
│  ├─ proxy.ts                        session refresh + /admin and /account gate (defence in depth only)
│  ├─ features/                       domain logic: framework-free, unit-testable
│  │  ├─ booking/      state-machine · holds · availability · cancel · manual
│  │  ├─ pricing/      quote · tax · refund-policy · money
│  │  ├─ payments/     razorpay-client · order · verify · webhook · confirm · reconcile
│  │  ├─ notifications/ outbox · templates · email/ · whatsapp/{provider.ts, meta-cloud.ts}
│  │  ├─ invoices/     numbering · pdf
│  │  ├─ photos/       upload · pipeline · variants · health · alt-suggest
│  │  ├─ units/ · homepage/ · guests/ · documents/ · formc/ · audit/ · auth/ · settings/ · jobs/
│  ├─ experience/                     client-only motion and WebGL
│  │  ├─ core/         lenis · scroll · device-tier · transition-store · reduced-motion
│  │  ├─ canvas/       SharedCanvas · view registry · texture cache
│  │  ├─ shaders/      depth-door · ribbon · ripple · grade · grain · crossfade (.glsl)
│  │  ├─ chapters/     00-preloader … 09-reserve · footer (each: dom.tsx, webgl.tsx, mobile.tsx)
│  │  └─ cursor/ · dock/ · transitions/ · gallery/
│  ├─ ui/                             design-system primitives: Hairline, Numbered, Button, RangeCalendar, Sheet, Toast…
│  ├─ emails/                         React Email templates
│  ├─ lib/                            db · supabase/{server,browser,admin} · env (Zod) · crypto · rate-limit · dates
│  └─ styles/                         tokens.css · globals.css
├─ prisma/  schema.prisma · sql/ · migrations/ · seed.ts
├─ scripts/ bulk-import.ts · bake-neighbourhood.ts · reprocess-photos.ts
├─ tests/   unit/ · integration/ (real Postgres) · e2e/ (Playwright, Razorpay test mode)
├─ supabase/ config.toml · storage-policies.sql
├─ docs/
├─ .env.example · vercel.json (crons) · README.md
```

Rule: **components never import Prisma.** Pages call `features/*` services, which return plain, serialisable view models. That keeps the booking maths testable without a browser.

---

## 5. Data model

The full model is in [`prisma/schema.prisma`](../prisma/schema.prisma): 35 models and 23 enums, grouped and commented. The invariants that matter most:

- **Money is integer paise** everywhere. A booking freezes its `lineItems`, totals and `policySnapshot` when the hold is created. Changing rates or the cancellation policy later never changes an existing booking.
- **Stay dates** are `@db.Date` in IST, as half-open ranges `[checkIn, checkOut)`. `stay daterange` is a generated column, so it can't drift from the dates.
- **Booking ↔ booking:** a Postgres exclusion constraint. **Booking ↔ owner block:** a per-unit advisory-lock trigger. **Block ↔ block:** an exclusion constraint.
- **Soft delete** (`deletedAt`) for units and photos, with a 30-day Trash. Guest ID files are *purged* from storage on schedule. The row stays as proof of deletion.
- **Idempotency** is unique keys, not hope: `WebhookEvent.id`, `Payment.razorpayPaymentId`, `Refund.idempotencyKey`, `Notification(bookingId, template, channel, recipient)`, `Job.dedupeKey`.
- **"Needs info"** comes from `placeholderFields[]` on `Unit` and `Settings`. The seed fills these, and editing a field clears it.
- **AuditLog is append-only.** A trigger rejects UPDATE and DELETE.

**Verified** on Postgres 16 (now an automated suite in `tests/integration/`):

| Test | Result |
|---|---|
| Two overlapping holds, fired at the same moment | One succeeds; the other gets `booking_no_overlap` violation |
| Back-to-back stay (check-out day = next check-in) | Allowed |
| Owner block racing a booking on the same nights | Booking wins; block rejected by the guard |
| New booking over a `CHECKED_IN` guest's nights | Rejected |
| Stale hold swept in the same transaction as a new hold | Old hold → `EXPIRED`, new hold succeeds |
| `DELETE FROM "AuditLog"` | Rejected |
| `prisma migrate diff` after the hand-written SQL | Empty: Prisma won't fight the constraints |

---

## 6. Booking engine

### 6.1 State machine (`features/booking/state-machine.ts`, the only code allowed to change `status`)

```
          ┌──────── hold expires (sweep or cron) ───────► EXPIRED ──┐
  HELD ───┤                                                          │ late payment captured:
          └── payment.captured ──► CONFIRMED ──► CHECKED_IN ──► COMPLETED
                                       │                             │ dates still free → CONFIRMED
                                       └── guest/admin cancel ──► CANCELLED ──► REFUNDED (on refund.processed)
                                                                     │ dates taken → full auto-refund + notify both
```

### 6.2 Pricing (`features/pricing/quote.ts`, pure function, exhaustively unit-tested)

For each night `d` in `[checkIn, checkOut)`:
1. Season = the highest-priority `SeasonalRate` covering `d` (if any).
2. Weekend night = weekday of `d` is in `weekendNights` (default Fri + Sat nights).
3. Rate = weekend ? `season.weekend ?? season.nightly ?? plan.weekend ?? plan.base` : `season.nightly ?? plan.base`.
4. Min nights = the **largest** `minNights` among the plan and every season the stay touches.

Extras: `max(0, guests − baseGuests) × extraGuestPaise × nights`, plus the cleaning fee once. The coupon applies to the accommodation subtotal and is capped by `maxDiscountPaise`.

**GST:** each night's slab is chosen from **that night's** declared tariff after discount, so a stay mixing ₹7,000 and ₹9,000 nights is taxed correctly per night. Fees take the accommodation slab (composite supply). Place of supply is the property, so tax always splits CGST/SGST, even for out-of-state guests. Rounding: per line, half-up, to the paisa. *Rates are seeded as editable placeholders. Confirm them with your CA before going live.*

### 6.3 Checkout flow

1. **Reserve** → `POST /api/holds` (Turnstile, rate limit, Zod). In one transaction: sweep stale holds → price on the server → insert `HELD` with `holdExpiresAt = now + 15 min`. A conflict returns "These dates were just taken" with the next free dates.
2. **Your stay:** price summary, coupon (re-priced on the server), visible countdown.
3. **Your details:** email OTP sign-in (or phone via WhatsApp), address, arrival time, requests. ID upload goes directly to the private bucket at `guest-docs/<bookingId>/…`. Foreign nationals get the Form C fields. Consent is recorded (purpose, notice version, time).
4. **Pay:** `POST /api/payments/order` re-checks that the hold belongs to this session and is still live. It creates the Razorpay order with `amount = booking.totalPaise`, `receipt = booking.code` and `notes.bookingId`. An existing order is reused if the amount is unchanged. Checkout opens with `timeout` = seconds left on the hold.
5. **After payment:** the client handler posts to `/api/payments/verify`, which checks the HMAC signature and then **fetches the payment from Razorpay** server-to-server. If it's captured, it runs `confirmBooking()`. The webhook runs the same idempotent function. Whichever arrives first wins, and the second is a no-op. The confirmation page polls ("Confirming with your bank…") for the rare case where both are slow.

### 6.4 `confirmBooking(bookingId, payment)`, one transaction

`SELECT … FOR UPDATE` the booking, then branch on its status:
- **CONFIRMED** → do nothing.
- **HELD** → mark it CONFIRMED.
- **EXPIRED or CANCELLED** (late payment) → try to re-confirm inside a savepoint. If the constraint or guard raises `23P01`, roll back to the savepoint, record a `LATE_PAYMENT_CONFLICT` refund and enqueue it, then notify the guest and you.

Then, in the same transaction: assign the invoice number (gapless per financial year), apply the coupon redemption, and enqueue the guest email + WhatsApp, the owner alerts, the 48-hour reminder (`sendAfter`) and the post-stay thank-you.

### 6.5 Webhooks (`/api/webhooks/razorpay`)

Read the raw body, then verify `X-Razorpay-Signature` against the webhook secret. Insert into `WebhookEvent`. If that event id was already processed, return 200 and stop. Then dispatch:
- `payment.captured`, `order.paid` → `confirmBooking`
- `payment.failed` → payment marked FAILED and the owner is alerted. The hold stays open so the guest can retry.
- `refund.processed`, `refund.failed` → the refund row is updated. The booking becomes REFUNDED when the refund is processed.

A **reconciliation cron** (every 10 minutes) asks Razorpay about any order still `CREATED` with a non-final booking, so a lost webhook can't strand a paid guest. *The Razorpay dashboard must have auto-capture on.*

### 6.6 Cancellation and refunds

Hours before check-in are measured to the unit's check-in time in IST. The rule that applies is the first one in `policySnapshot` where hours-before ≥ its threshold:

`refund = pct × (accommodation + extra guests + their GST) + (refundsFees ? cleaning + its GST : 0) + deposit`

The guest sees the exact amount before confirming. Refunds go out through the Refunds API with an idempotency key. The maths is pure and has table-driven unit tests.

---

## 7. Photo pipeline

1. **Upload (admin, phone or desktop):** files are pre-checked in the browser: type, and dimensions where the browser can decode the format. A `Photo` row is created with status `UPLOADING`. The file goes to the `originals` bucket over TUS with per-file progress.
2. **Uploaded** → `PROCESS_PHOTO` job (`dedupeKey = photoId:version`), started immediately by `after()`.
3. **Worker** (Node runtime, `maxDuration` 300):
   - Decode HEIC through `heic-convert`.
   - `sharp().rotate()`, which also strips EXIF and GPS. sharp drops metadata unless asked to keep it.
   - Reject anything under 1600 px on the long edge with a message naming the actual size.
   - Generate AVIF + WebP at 480 / 960 / 1600 / 2400 / 3200, never upscaling.
   - Create a 16 px blur placeholder and the dominant colour + 5-colour palette.
   - Upload to `photos/<id>/v<version>/<w>.<fmt>` with an immutable cache header, then set `READY`.
   - Failures retry with backoff up to 5 times, then go to `FAILED` with a readable error and a Retry button.
4. **Reprocess all:** bumps `variantVersion` and enqueues every photo. Old variants are deleted once the new ones are ready.
5. **Bulk import:** `scripts/bulk-import.ts` reads `/import/<unit-slug>/<category>/…` and goes through steps 1–3 (same code, no shortcuts).
6. **Health checklist per unit:** no hero, fewer than 8 photos, missing alt text, or missing time-of-day shots for Dawn / Noon / Golden / Night.
7. **Delete guard:** if the photo is a cover, OG image, chapter slot or hotspot, you pick a replacement first. Then it's a soft delete with an Undo toast, and the photo goes to Trash.

---

## 8. Notifications

All messages go through the outbox. Before Phase 6 you'll need these **WhatsApp templates** approved by Meta (I'll draft their wording):

`booking_confirmed`, `arrival_reminder_48h`, `post_stay_thanks`, `booking_cancelled`, `refund_issued`, `payment_issue_late_refund`, `otp_authentication`, and for you: `owner_new_booking`, `owner_cancellation`, `owner_payment_failed`.

Every email template is in React Email, in the site's palette and type, with a plain-text alternative.

---

## 9. Admin, auth and security

- **Roles** live in `Profile.role` and are re-read from the database on every admin mutation. They are never trusted from the client or from JWT claims alone. A single `requireAdmin({ role?, aal: 'aal2' })` guard is used by every admin server action and route handler. `proxy.ts` gating is only a convenience layer.
- **OWNER** must enrol TOTP (Supabase MFA). Admin sessions time out after 30 idle minutes. **MANAGER** can't touch rates, refunds or deletes, enforced on the server, not by hiding buttons.
- **Audit log** on every admin write, with before/after JSON and a hashed IP.
- **Headers:** CSP with nonces (Razorpay and Turnstile origins allow-listed), HSTS, `frame-ancestors 'none'`.
- **Uploads:** MIME type sniffed from the file bytes, not the extension. SVG floor plans are sanitised (DOMPurify) before they're stored or rendered.
- **Secrets:** server-only (`import 'server-only'`). The environment is validated by Zod at boot, and the build fails if a secret is missing. `.env.example` documents every variable.

---

## 10. Performance plan

- **Device tiers**, decided on the client after hydration:
  - `full`: desktop, WebGL2, detect-gpu tier ≥ 2
  - `lite`: phones and weak GPUs. No WebGL on the homepage except the hero shader on capable phones.
  - `static`: reduced motion, Save-Data, no WebGL
- The server always renders the `static` DOM, so content, SEO and LCP never wait for JavaScript.
- **Budgets (gzipped JS):**
  - Homepage first load ≤ 170 KB. three.js + R3F (about 250 KB) load only after the hero is interactive and idle.
  - Property page ≤ 120 KB, with no three.js chunk at all.
  - Checkout ≤ 110 KB, with the Razorpay script injected only on the Pay step.
- **WebGL:** DPR clamped to [1, 1.75]. Frame time is sampled over 2 s, and the scene steps down a tier if it misses budget. Textures come from the 960/1600 variants, never 3200. `frameloop="demand"` when nothing is moving. Rendering pauses when the tab is hidden or the chapter is off-screen.
- CLS: every image has width/height from the pipeline, and fonts use `size-adjust` fallbacks.

---

## 11. Testing

| Layer | What |
|---|---|
| Unit (Vitest) | Pricing (weekends, seasons, overlaps, min nights, coupons, GST slab per night, rounding), refund policy table, invoice numbering, state-machine transitions, Zod schemas |
| Integration (Vitest + real Postgres) | Concurrency: 20 parallel holds on the same dates → exactly one succeeds. Block vs booking race. Webhook replay idempotency. Late payment → refund path. Constraint presence after migrate. |
| E2E (Playwright, Razorpay test mode, `--trace off`) | Property → hold → OTP → ID upload → pay (test UPI/card) → confirmed + email captured. Cancel → refund. Admin upload → photo READY → visible on the site. |
| Quality | Lighthouse CI on home, a property page and checkout (mobile profile), axe accessibility checks, reduced-motion snapshot run |

CI: GitHub Actions with a Postgres 16 service (with `btree_gist`).

---

## 12. Phases and exit criteria

| Phase | Done when |
|---|---|
| 1. Foundations | App boots locally and on a Vercel preview. Tokens and type are visible on a style page. Migrations + integrity SQL applied on Supabase. OTP login works. OWNER is enrolled in MFA. Seed loads 11 placeholder units with "Needs info". Integrity tests pass in CI. |
| 2. Admin: properties + photos | You can create, edit, publish and reorder all 11 units from your phone. Uploads (including HEIC) process to READY. Focal point, reorder, Trash/Undo, preview and revalidation all work. **You load real content here.** |
| 3. Homepage | Chapters 00–09 + footer + dock on real data, in all three tiers. Homepage content editor. Lighthouse ≥ 90 on mobile. |
| 4. Property pages | Hero hand-off from the Collection, gallery, route transitions, booking card (quote only). |
| 5. Booking engine | Holds, countdown, checkout steps 1–2, ID upload, Form C fields, consent. Concurrency test green. |
| 6. Payments + notifications | Test-mode payments end to end, webhooks, late-payment refund, cancellations, invoices, email + WhatsApp. |
| 7. Operations admin | Calendar, bookings, manual bookings, rates, coupons, reports, iCal, audit viewer. |
| 8. Legal + SEO | Policy pages (drafts for your lawyer), JSON-LD, sitemap, per-unit OG images. |
| 9. QA + deploy | All §10 quality bars measured and reported, README complete, production cut-over checklist. |


**Phase 3 results** (production build, Lighthouse 12.8 mobile, three runs on a local server): performance 89, 89, 90; accessibility, best practices and SEO 100. CLS 0. Observed LCP 100–170 ms; Lighthouse's simulated slow-4G LCP is 3.3–3.4 s, which is the part keeping performance at the 90 line. First-load JavaScript is 197 kB gzipped; three.js (≈ 950 kB raw) and GSAP load only after the page is up, and three.js only on the full tier. To be re-measured on Vercel with real photos in Phase 9.

**Phase 4 results** (production build, Lighthouse 12.8 mobile, three runs on a local server): property page performance 85, 89, 92; accessibility, best practices and SEO 100; CLS 0. Homepage unchanged at 89–90. Pricing: 23 unit tests (every amount worked by hand), quotes and the calendar tested against the database. Decisions taken (flag any you'd change): fees take the highest GST slab of the stay; a refundable deposit, if set, is shown as its own untaxed line and included in the total; the exact address is hidden until booking.

**Phase 5 results:** holds, checkout steps 1–2, guest registration, ID upload and Form C, working end to end on the local stack. Ten simultaneous Reserves for the same nights produce exactly one hold (integration test). Unit tests 117, integration tests 65, browser suites for checkout, property pages, admin and the homepage all pass. Lighthouse mobile on checkout: performance 87, best practices 100, accessibility 96 before the one contrast fix (the dimmed Pay step, since removed); SEO is low on purpose, as checkout is `noindex`. Decisions taken (flag any you'd change): a hold is tied to the browser by a signed cookie until the guest signs in; offer codes re-price at current rates; ID files from holds that never became bookings are deleted after one day; phone numbers are verified with a WhatsApp code through Supabase's phone-change flow.

**Phase 6 results:** Razorpay payments, webhooks, late-payment and duplicate-payment refunds, guest cancellation with policy refunds, gapless GST invoices (PDF), and the email + WhatsApp outbox, working end to end on the local stack against a stand-in Razorpay that signs its responses and webhooks exactly like Razorpay (Razorpay, Resend and Meta can't be reached from the build environment; the production client is the one tested). The browser suite pays, fails a payment, confirms, checks both emails and the WhatsApp send, downloads the invoice, cancels and follows the refund to REFUNDED, then plays a late payment where another guest took the dates during the payment window. Integration tests (14) cover four concurrent reports of one payment confirming once, the savepoint path, six bookings confirming at once getting consecutive invoice numbers, forged and replayed webhooks, reconciliation and refund idempotency. Unit tests 149 (refund maths table-driven, every boundary), integration 79, all passing. A Content Security Policy is now sent on every page (not nonce-based: nonces would force every page to render per request and give up the static shells; see the comment in `next.config.ts`), with no violations across the homepage (all tiers), property pages, checkout, account and admin. Lighthouse mobile is unchanged from Phase 4 (homepage 86, property page 85, accessibility and best practices 100); this phase adds no JavaScript to public pages, and Razorpay's script loads only when a guest is about to pay. Decisions taken (flag any you'd change): a payment for an out-of-date amount, or a second payment, is refunded in full automatically; a late payment re-confirms if the dates are still free; the cleaning fee is refunded in full whenever the policy says fees are refundable, whatever the percentage; refunds use Razorpay's normal speed; owner alerts for failed payments are one per booking; the thank-you goes at 6 pm on check-out day; cancellations don't issue a GST credit note yet (Phase 7).

**Phase 7 results:** the operations admin: overview with today and "needs you", bookings (search, detail, check-in/out, cancel with policy/full/none/agreed refund, goodwill and deposit refunds, retries, ID documents and Form C behind logged views, notes, resend), phone and walk-in bookings (offline payments, invoice on payment), calendar with owner blocks, iCal export and import (clashes reported, not overwritten), rates/GST slabs/cancellation policies/bulk seasons, offer codes, settings (clearing "Needs info"), reports with bookings and GST-register CSVs, the activity log, and GST credit notes in their own gapless series. Owner-only actions are enforced on the server (a manager gets 403 from the CSV endpoint, not just a hidden button). Unit tests 157, integration 85; the browser run covers a phone booking, a refused clash, an agreed partial refund marked done offline with its credit note, blocking and unblocking, the iCal link, an offer code, settings, the CSV and the manager's limits. Found and fixed on the way: two dialogs on one page shared an id, so the second was announced with the first's title (all admin dialogs now get unique ids). Decisions taken (flag any you'd change): cancelling and refunding are owner-only; reports and the activity log are owner-only; a phone number the admin enters for a phone booking with messages ticked counts as verified for WhatsApp; imported iCal stays block the nights but aren't echoed back in our export; credit notes split a refund in the invoice's taxable/GST proportions.

**Phase 8 results:** five policy pages, editable as text with business facts filled from Settings ("(to be confirmed)" where unknown, never an invented value), drafts for your lawyer that say so and stay out of search until marked reviewed; a safe Markdown subset rendered to React elements (no HTML, links limited to this site, https, mailto and tel; tested against script and javascript: injection). JSON-LD for the business and each residence, sitemap, robots, per-residence and homepage share images in the site's serif (the display face converted from WOFF2 to TTF for the image renderer, as its OFL licence allows), Open Graph and Twitter defaults, and noindex for test sites and Vercel previews. Unit tests 165, integration 85; the browser run checks every policy page, the review switch end to end, the structured data, the sitemap, robots and share image, with no CSP violations. Decisions taken (flag any you'd change): drafts are visible to visitors (marked as drafts) rather than hidden, so you can read them in place; no review ratings in structured data; street address kept out of structured data, like the residence pages.

**Phase 9 results** (production build, local server; full figures in the README's Quality section):
- **Accessibility:** axe-core (WCAG 2.1 A/AA) on every page type, phone and desktop, public and admin: no serious or critical issues, after fixing:
  - the weekday letters in the availability calendar (contrast);
  - faded status badges and inactive offer codes in the admin (contrast);
  - the "no photo" placeholder (contrast);
  - the wordmark, whose accessible name was on an element screen readers ignore, on every page.
- **Lighthouse mobile:** homepage 84–89, property page 81–86, checkout 96, availability 91; accessibility 100 throughout; CLS 0.
- **LCP:** observed 0.11–0.18 s; the simulated slow-4G figure (3.6–3.8 s for the homepage and property page) is still above the 2.5 s target, unchanged since Phase 3, and needs confirming with real-user data on Vercel.
- **JavaScript budgets:** checkout cut from 248 to 139 kB at first load by loading the Supabase client only for phone verification and keeping the validation library off the browser. The homepage (169 kB) meets its budget. The property page (about 160 kB) and checkout are over theirs (120 and 110 kB), which were set before measuring React 19 + Next.js's own baseline of about 130 kB.
- **Added:**
  - the test-site switch (`TEST_SITE=1`): never indexed, a banner, codes in the hosting logs;
  - `/api/health`, which with the cron secret also reports missing settings by name and job health;
  - `npm run check:env`;
  - branded 404 and error pages;
  - `docs/DEPLOY.md`: test site, the real site, the cut-over checklist, pg_cron as the alternative to Vercel Pro, troubleshooting.
- **Unchanged:** CI was already running typecheck, lint, unit and integration tests, a schema-drift check (the hand-written Phase 6–8 migrations match the schema exactly) and the build.
- **Accepted:** an `npm audit` advisory in a Prisma CLI dependency (not in the request path; the only fix downgrades Prisma).

---

## 13. What I need from you

**Before Phase 1:** decision #1 (Next 16), a Supabase project (or permission to set it up with you), and a Vercel account. Create the GitHub repo `NovaStays` too, if you'd like the code pushed.

**Before Phase 2 (can be placeholders until then):** city and neighbourhood, the 11 unit names and specs, a logo file or "design a wordmark", and #20 (alt text).

**Before Phase 5–6:** decisions #5, #8 and #9. A Razorpay account (test keys are enough to build). Meta WhatsApp Business setup. Your cancellation policy, house rules and GSTIN (if registered). ID retention days.

Every Section 1 business fact is currently blank. That's fine: the seed will create clearly marked placeholders, and nothing will be invented.

**To launch (all code is done):** the accounts and settings in `docs/DEPLOY.md` §B, your details in Admin → Settings and Properties, GST slabs confirmed with your CA, the legal pages reviewed by your lawyer, WhatsApp templates approved by Meta, Razorpay KYC, and decisions #8 (deposit) and #9 (Vercel Pro or pg_cron).
