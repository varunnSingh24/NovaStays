# Urban Nova Stays

The direct-booking website for Urban Nova Stays: 10 luxury flats and 1 studio. Guests browse the residences, check live availability, register, pay through Razorpay and get a confirmation, all on this site.

**All nine build phases are complete.** Guests can reserve, pay through Razorpay (test mode until you switch keys), get a confirmation by email and WhatsApp, download a GST invoice, and cancel for the refund their policy allows. You run bookings, the calendar, prices, offer codes, settings, reports and the policy pages from `/admin`.

**To put it online, follow [`docs/DEPLOY.md`](docs/DEPLOY.md):** a test site first (free plans, test payments, about 40 minutes), then the real site once your details are in, the legal pages are reviewed and Razorpay has approved your account.

| Document | What's in it |
|---|---|
| [`docs/PLAN.md`](docs/PLAN.md) | Architecture, booking engine, photo pipeline, security, phases |
| [`docs/MOTION_SPEC.md`](docs/MOTION_SPEC.md) | The scroll experience, chapter by chapter |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | **Going online:** test site, the real site, the cut-over checklist, scheduled jobs, what to check when something goes wrong |
| [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md) | One-time Supabase setup, step by step |
| [`.env.example`](.env.example) | Every environment variable, explained |
| [`e2e/README.md`](e2e/README.md) | Browser tests against a local Supabase stand-in |

## Stack
Next.js 16 (App Router, Cache Components) · TypeScript · Tailwind CSS 4 · Prisma 7 on Supabase Postgres · Supabase Auth and Storage · GSAP + ScrollTrigger and Lenis (motion) · three.js via React Three Fiber (WebGL) · Razorpay · React Email (Resend) · WhatsApp Cloud API · pdf-lib · Zod · Vitest · Playwright.

## Run it locally
Requires Node 22+ and a Postgres database: your Supabase project, or a local Postgres 16 for development.

```bash
npm install
```
```bash
cp .env.example .env.local
```
Fill in `.env.local`, then:
```bash
npm run db:migrate
```
```bash
npm run db:seed
```
```bash
npm run dev
```
Open http://localhost:3000. The design system is at `/styleguide` and the admin at `/admin`. To create your owner account, follow [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md) §7.

## Commands
| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run typecheck` / `npm run lint` | TypeScript check, ESLint |
| `npm test` | Unit tests (fast, no database) |
| `npm run test:integration` | Integration tests against `TEST_DATABASE_URL`, which they **wipe** |
| `npm run db:migrate` | Apply migrations (production-safe) |
| `npm run db:migrate:dev` | Create a new migration while developing |
| `npm run db:seed` | Seed placeholders. Safe to re-run: it never overwrites your edits. |
| `npm run admin:grant -- <email> <OWNER\|MANAGER\|GUEST>` | Grant or revoke admin access |
| `npm run photos:import -- <folder> [--dry-run]` | Bulk-import photos from a folder (see below) |
| `npm run check:env` | Before deploying: which settings are missing or risky (names only, never values) |
| `npm run db:first-install` | Load the starting placeholders on an empty database (runs on every deploy; does nothing once set up) |

## Adding properties and photos
Everything is managed in **/admin**. Nothing about properties or photos lives in code.

- **Properties → a property:** edit any tab. Changes save automatically as a *draft*. Nothing changes on the site until you press **Publish changes** (or **Publish** the first time). **Preview ↗** shows the page exactly as guests will see it, draft included.
- **Photos tab:** drop photos in (JPG, PNG, iPhone HEIC or WebP; at least 1600px on the long side; up to 50 MB). They upload straight to storage, resuming if the connection drops, then turn into AVIF and WebP at five sizes with location data stripped. Click a photo to set its room, time of day, alt text, caption and focal point, or to make it the cover. Drag to reorder, or drag into another group to change its category.
- **Before publishing**, a property needs confirmed basics, a nightly rate and a cover photo. The page tells you exactly what's missing.
- **Many photos at once from a computer:** arrange them as `import/<property-address>/hero/…`, `rooms/<Room name>/…`, `details/…`, `time-of-day/<dawn|noon|golden|night>/…` and `brand/…`, then:
  ```bash
  npm run photos:import -- ./import --dry-run
  ```
  ```bash
  npm run photos:import -- ./import
  ```
  It's safe to run again: photos already imported are skipped.

## Editing the homepage
**/admin/homepage** lists every chapter, 00 to 10 and the footer.

- **Copy and photos are drafts.** Typing saves a draft (about a second later); choosing photos for a chapter's slots does too. **Open preview ↗** shows the homepage with every draft in place. **Publish** makes them all live at once; **Discard drafts** throws them away.
- **Shown / Hidden** turns a chapter on or off on the live page straight away. So does the **featured residence** for the floor-plan chapter (only residences with a floor plan are offered).
- **Placeholder copy** like `[Noon line]` is marked "Needs info" and never appears on the live page; it shows, marked, in the preview. A chapter with nothing real to say stays hidden.
- **At a glance** (after the manifesto) has nothing to write: its numbers are counted from your published residences and Settings (how many residences, the most guests one sleeps, the lowest nightly rate before GST, check-in time) and they count up as the band scrolls in, with the residence names drifting past below. Check-in is left out when residences have different times. Only its title is editable.
- **The Details** waits for words: its close-up photos appear only once the chapter has an intro or at least one number, so photos never stand there unexplained.
- **Photos** can come from any residence or the Brand library. An empty slot falls back sensibly (the editor says how), and photos from an unpublished residence never appear publicly.
- **Reviews** live under **/admin/reviews**: real guests' words only, entered by you with where they came from, and you confirm each one is genuine. Guest Words stays hidden until at least one review is published (and the chapter is switched on).

## Property pages and prices
Each residence lives at `/residences/<address>`: the photo from the homepage morphs into the page's hero, then the story, room-by-room photos (tap any photo for the fullscreen gallery), amenities, check-in times, the cancellation policy in plain words, a map of what's nearby, and other residences.

**Prices are always calculated on the server** from the rates on the property's **Pricing** tab (base and weekend rates, seasons, minimum stay, cleaning, extra guests) and the GST slabs. The booking card asks the server for every quote; nothing the browser sends is trusted. Taken nights (bookings, owner blocks, and live 15-minute holds) are greyed out, without ever saying why. To change a price, edit the Pricing tab: it applies to the next quote.

How a stay is priced is in [`docs/PLAN.md`](docs/PLAN.md) §6.2. Two rules to confirm with your CA: each night's GST slab comes from that night's rate (after any offer), and fees (cleaning, extra guests) use the highest slab any night of the stay uses.

The exact address isn't shown on the page; guests get it once they've booked.

## Reserving and checking out
1. **Reserve** (on a residence page) holds the dates for **15 minutes** at the server's price. The database itself refuses a second hold on the same nights, even if two guests press Reserve at the same instant; the second guest is told and offered the next free dates.
2. **Checkout** (`/checkout/<booking code>`) shows the stay, a countdown and an offer-code field. Only the browser that made the hold, or the guest once signed in, can open it.
3. **Your details:** the guest signs in with an email or WhatsApp code, then gives their name, address, arrival time and requests, verifies their mobile by WhatsApp, and uploads ID: one government photo ID for Indian guests (masked Aadhaar, passport, driving licence, voter ID), or passport and visa for foreign nationals, who also fill in **Form C** (sent to the FRRO within 24 hours of arrival; the booking is flagged "Form C pending" for you). They must tick consent for keeping their ID (DPDP Act); it's recorded with the time and notice version.
4. **Pay** opens Razorpay Checkout (UPI, cards, netbanking, wallets) for the booking's server-side total. Razorpay's window closes itself when the hold does. The booking is confirmed only once the server has checked Razorpay's signature and asked Razorpay itself that the money was captured; Razorpay's webhook confirms it too, if the guest's browser closes first. Either way it's confirmed exactly once.

On confirmation, in one database transaction: the booking is CONFIRMED, its GST invoice gets the next number for the financial year (`UNS/2026-27/000001`, no gaps), the offer code is marked used, and the guest's and your messages are queued, with the 48-hour reminder and the thank-you scheduled.

**When things go wrong**
- **Payment fails:** the guest is told and can try again; you get one alert per booking, not one per attempt.
- **Payment arrives after the hold ended** (slow UPI, for example): if the dates are still free, the booking is confirmed anyway. If someone else took them meanwhile, the guest is refunded in full automatically and told why.
- **Paid twice, or paid an old amount** (an offer code added after the payment window opened): the extra payment is refunded in full automatically.
- **A webhook never arrives:** `/api/cron/reconcile` asks Razorpay about recent unpaid orders and pending refunds every 10 minutes.

## Cancelling and refunds
Guests cancel from **Your stays** (`/account`), which also lists their bookings, refunds and invoice downloads. Before they confirm, the page shows exactly what they'll get back under the policy frozen into their booking:

- the policy's percentage (by hours before the check-in **time**, India time) of the stay: nights and extra guests, less any offer, with their GST;
- the cleaning fee and its GST in full, if the policy refunds fees;
- the deposit, in full;
- never more than was paid.

The dates go back on sale the moment they cancel. The refund is made through Razorpay with an idempotency key (a retry can never refund twice); when Razorpay reports it processed, the booking becomes REFUNDED and the guest is told. A refund Razorpay refuses is kept as FAILED, listed on the admin Overview, and can be retried from the booking.

## Messages
Every message is queued in the database with the change it describes (if the booking doesn't commit, nothing is sent), sent by the job runner, retried with backoff, and never sent twice. Scheduled ones (reminder, thank-you) are skipped if the booking was cancelled in the meantime.

| Message | Email | WhatsApp | To |
|---|---|---|---|
| Booking confirmed, with price breakdown | ✓ | ✓ | Guest |
| Arrival reminder, 48 h before check-in | ✓ | ✓ | Guest |
| Thank you, 6 pm on check-out day | ✓ | ✓ | Guest |
| Booking cancelled, with the refund | ✓ | ✓ | Guest |
| Refund sent | ✓ | ✓ | Guest |
| Late payment refunded | ✓ | ✓ | Guest |
| New booking · Cancellation · Payment failed | ✓ | ✓ | You (Settings → notifications) |

WhatsApp goes only to a number the guest verified with a WhatsApp code. Emails are React Email templates in the site's palette, with a plain-text version; contact details appear only once they're filled in (no "Needs info" placeholder ever reaches a guest).

### WhatsApp templates
Create these in WhatsApp Manager (category **Utility**, language **English (en)**), with exactly these names and body variables, then wait for Meta's approval. Wording is yours; keep the variables in this order.

| Template | Body variables |
|---|---|
| `booking_confirmed` | {{1}} first name, {{2}} residence, {{3}} check-in date, {{4}} check-out date, {{5}} booking code. URL button: `https://<your-domain>/account/bookings/{{1}}` (booking code) |
| `arrival_reminder_48h` | {{1}} first name, {{2}} residence, {{3}} check-in day, {{4}} check-in time |
| `post_stay_thanks` | {{1}} first name, {{2}} residence |
| `booking_cancelled` | {{1}} first name, {{2}} booking code, {{3}} refund amount |
| `refund_issued` | {{1}} first name, {{2}} amount, {{3}} booking code |
| `payment_issue_late_refund` | {{1}} first name, {{2}} residence, {{3}} amount, {{4}} booking code |
| `owner_new_booking` | {{1}} booking code, {{2}} residence, {{3}} dates, {{4}} guest name, {{5}} amount paid |
| `owner_cancellation` | {{1}} booking code, {{2}} residence, {{3}} dates, {{4}} refund |
| `owner_payment_failed` | {{1}} booking code, {{2}} residence, {{3}} reason |
| `otp_authentication` | Category **Authentication**, with a "Copy code" button (Phase 1) |

To switch WhatsApp provider (Gupshup, Twilio, Interakt…), add one class implementing `MessagingProvider` in `src/features/messaging/` and set `MESSAGING_PROVIDER`. Email works the same way (`src/features/notifications/email.ts`, `EMAIL_PROVIDER`).

## Invoices
A GST tax invoice is issued the moment a booking is confirmed and never edited afterwards: seller and guest details, SAC 996311, taxable value, CGST and SGST (accommodation is always taxed where the property is, so never IGST), and the deposit shown separately as held, not invoiced. The PDF is kept in a private bucket and downloaded from the guest's account (or by an admin); nobody else can fetch it. Seller facts still marked "Needs info" when an invoice is issued (GSTIN, address) print as "—" and are listed in its footer, so **fill in Settings before going live**. When a refund of an invoiced booking is processed, a GST credit note is issued against the invoice (see Running the business).

## Going live with Razorpay
1. Razorpay Dashboard → **Account & Settings → API keys**: generate **test** keys first. Put them in `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (server only).
2. **Payment capture: automatic** (Account & Settings → Payment capture), so authorised payments are captured without a manual step.
3. **Webhooks → Add new webhook**: URL `https://<your-domain>/api/webhooks/razorpay`, a secret of your choosing (also in `RAZORPAY_WEBHOOK_SECRET`), events `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`.
4. Make a test booking with Razorpay's test UPI ID or test card, cancel it, and check the refund and both emails arrive.
5. When KYC is approved, generate **live** keys, create the same webhook in live mode, swap the three values, redeploy.

Leave `RAZORPAY_API_BASE` and `NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL` unset in production: they exist only to point development at the local stand-in gateway.

ID files go straight from the guest's browser to a **private** storage bucket (never through the website's server), are checked for their real file type, and are **deleted automatically** after check-out plus the retention days in Settings (30 by default), or a day after a hold lapses. Passport and visa numbers are stored encrypted. Unpaid holds expire every minute (`/api/cron/run-jobs`); expired ID files are deleted daily (`/api/cron/purge`).

Offer codes (Admin → Offer codes) are checked and priced on the server, and attempts are rate-limited so codes can't be guessed.

## Running the business (/admin)
| Screen | What you do there | Who |
|---|---|---|
| **Overview** | Who arrives and leaves today, the next 7 days, and anything waiting on you: Form C due, failed refunds, unpaid phone bookings, calendar clashes, messages that didn't send | Both |
| **Bookings** | Search and filter; open a booking to check guests in and out, read their details and ID (each view is logged), copy Form C into the FRRO portal and mark it submitted, resend the confirmation, keep notes | Both |
| | Cancel with a refund by the policy, in full, none or an agreed amount; refund a deposit or a goodwill amount; retry a failed refund | Owner |
| **Phone or walk-in booking** | Confirmed straight away at the residence's price with GST (or an agreed nightly rate); paid now or later (record the payment when it arrives, and the invoice is issued then). The database refuses clashes exactly as online | Both |
| **Calendar** | Every residence by month; block nights (owner stays, maintenance) and unblock them | Both |
| | Calendar sync with Airbnb, Booking.com or Google (iCal): each residence's secret export link, and their link imported every 10 minutes. A clash is shown, never overwritten | Owner |
| **Rates** | All residences' prices at a glance; GST slabs; cancellation policies; one season added to several residences at once | Owner |
| **Offer codes** | Create, limit (dates, uses, per guest, residences, minimum nights or value) and turn off | Owner |
| **Reports** | Occupancy, nights, average rate, money in and out, GST (invoices less credit notes) for any period; bookings CSV and GST register CSV for your CA | Owner |
| **Settings** | Business name, legal name, address, GSTIN, contact details, check-in times, default policy, ID retention, alert recipients. Filling a field clears its "Needs info" flag | Owner (manager can view) |
| **Activity** | Every admin change with before and after; can't be edited or deleted | Owner |

**GST credit notes:** when a refund of an invoiced booking is processed (a cancellation, or a goodwill refund), a credit note is issued against the invoice from its own gapless series (`UNS/CN/2026-27/000001`), splitting the refund into taxable value and GST in the invoice's proportions. Deposit returns and refunds of money that was never invoiced (late or duplicate payments) don't get one. ⚑ Confirm the method with your CA.

**Phone bookings paid to you directly** are refunded by you too: the refund waits on the booking until you mark it done with a reference.

## Policy pages and search engines
- **Terms, Privacy, Cancellation & refunds, House rules, Contact** (`/terms`, `/privacy`, `/cancellation-refund`, `/house-rules`, `/contact`) are editable in **Admin → Legal pages**. They start as drafts describing how this site actually works (holds, payments, refunds, ID retention under the DPDP Act, the services it uses); business details are filled in from Settings, and anything not yet there reads "(to be confirmed)". **They are not legal advice: have a lawyer review them**, then mark each one reviewed. Until then a page says it's a draft and is hidden from search engines. Editing a reviewed page puts it back to draft.
- The cancellation page lists the real policies your residences use, as tables; the house-rules page lists each residence's own rules.
- **Structured data** (schema.org): the business as a LodgingBusiness, each residence as a VacationRental with its accommodation details and breadcrumbs. Only facts you've filled in, the city rather than the street address, and no review ratings (Google doesn't allow a business to mark up its own reviews).
- **Sitemap** (`/sitemap.xml`): home, availability, published residences, reviewed policy pages. **robots.txt** keeps admin, accounts, checkout and the API out.
- **Share images:** each residence gets a 1200×630 card (its cover photo, name and tagline) for links on WhatsApp and social media; the homepage gets one too.
- **Test sites and Vercel previews are never indexed:** set `SITE_NOINDEX=1` on a test site; previews are detected automatically.

## How the homepage behaves on different devices
The page is fully readable with no JavaScript: every chapter is rendered on the server. Motion is added on top, by device:

| Tier | Who gets it | What they see |
|---|---|---|
| **full** | Desktop with a mouse, ≥ 1024 px, a real GPU, ≥ 4 cores | Smooth scroll, pinned chapters, the WebGL doorway, residence ribbon, day grading and the floor plan rising into 3D |
| **lite** | Phones, tablets, software GPUs, slower machines | The same story with GSAP and CSS only (no WebGL), phone-specific layouts |
| **static** | "Reduce motion" turned on, or Data Saver | No smooth scroll, no pinning, no preloader: the complete page, still |

A desktop that can't keep up steps down from full to lite on its own. For testing, add `?tier=full`, `?tier=lite` or `?tier=static` to any URL.

**Roles:** the OWNER can do everything. A MANAGER can edit properties and upload photos, but can't change prices, delete, or touch settings. The server enforces this, not just the buttons.

## Scheduled jobs
Three jobs, all requiring `CRON_SECRET`:
- `/api/cron/run-jobs`: expires unpaid holds, sends due messages (reminders, thank-yous, retries), makes refunds, renders invoice PDFs, then photo-processing retries. Should run every minute on the real site.
- `/api/cron/reconcile`: payments and refunds whose webhooks never arrived, and other channels' calendars (iCal). Every 10 minutes.
- `/api/cron/purge`: deletes ID files past retention, and empties Trash items older than 30 days (properties with bookings are never purged). Daily.

`vercel.json` runs each once a day, which every Vercel plan accepts. Run the first two more often with Supabase `pg_cron` (free) or Vercel Pro (decision #9; see `docs/DEPLOY.md`). Without that, confirmations, refunds and invoices still happen immediately after the request that caused them; only scheduled messages and retries wait.

## Quality (measured in Phase 9)
| Bar | Result |
|---|---|
| Accessibility | axe-core (WCAG 2.1 A/AA) on every page type, phone and desktop, public and admin: **no serious or critical issues**. Lighthouse accessibility 100 on every page measured. |
| Lighthouse (mobile, production build, local server) | Homepage performance 90–91 (85–86 before the phone pass in December), property page 81–86, checkout 96, availability 91; best practices 100; SEO 100 where pages are meant to be indexed |
| LCP | Observed 0.11–0.18 s. Lighthouse's simulated slow-4G estimate is 2.7 s (checkout), 3.4 s (homepage, was 3.8–3.9 s) and 3.6–3.8 s (property page), **above the 2.5 s target**. On the homepage most of that is the first-visit intro, which covers the hero for up to 1.2 s on phones; on a throttled phone (slow 4G, 4× slower CPU) the intro now lifts at about 3.6 s (was 4.8 s). To be confirmed on Vercel with real photos and real-user data (Vercel Speed Insights). |
| CLS | 0 on every page measured (target < 0.05) |
| Reduced motion | "Reduce motion" gets the complete page, still: no smooth scroll, pinning or preloader |
| JavaScript before the page is up (compressed) | Homepage 169 kB (budget 170). Property page 160 kB and checkout 150 kB (budgets 120 and 110 ✗: React 19 + Next.js alone are about 130 kB on every page). Motion code (GSAP, three.js) loads after the page is up, so a phone's homepage loads about 218 kB in all (was 276 kB). Phones never download smooth scrolling (Lenis) or the custom cursor, the booking dock animates with the browser's own engine (no animation library), and Razorpay's script loads only when a guest is about to pay |
| Fonts | 75 kB for all three families (was 159 kB): each file is cut down to the characters the site uses; see `src/styles/urban-nova-theme.css` |
| Tests | Unit, integration (real Postgres: concurrency, payments, refunds, invoices, iCal) and browser suites; CI runs typecheck, lint, unit and integration tests, a schema-drift check and the build on every push |

Re-run them: `E2E_BASE=http://localhost:3100 node e2e/quality.cjs <dir> [--admin]` against a production build (see `e2e/README.md`).

**Known and accepted:** `npm audit` reports a high-severity advisory in `effect`, used only by the Prisma command-line tool during migrations (not in any request). The only fix offered downgrades Prisma to 6; revisit when Prisma updates the dependency.

## Error alerts
Optional, through Sentry; off until `NEXT_PUBLIC_SENTRY_DSN` is set (setup and alert rules in `docs/DEPLOY.md`). The server reports crashed pages and API routes (`src/instrumentation.ts`), failed payment steps, admin actions and jobs that give up after their retries (`reportError` in `src/features/monitoring/report.ts`). In the browser, two small listeners wait for an error and only then load the Sentry SDK (`src/features/monitoring/client.ts`). Reports go through `/api/monitoring` on this site. Personal details (emails, phone numbers, cookies, request bodies, calendar-feed tokens) are stripped before anything is sent (`scrub.ts`, unit-tested); no performance tracing, no session replay.

## Rules this codebase keeps
- **The database makes double-booking impossible**, not the app code. See `prisma/migrations/*_booking_integrity`. The integration tests attack it with concurrent transactions.
- **Every new table needs row-level security.** A test fails if one is missing.
- **Money is integer paise.** Dates are calendar dates in IST, and stays are `[checkIn, checkOut)`.
- **No invented business facts.** Anything unknown is a placeholder flagged "Needs info" in the admin.
- **Every admin page, Server Function and API route checks the role on the server.** The proxy only handles redirects.
- **Every admin change writes an audit-log entry** in the same transaction as the change.
- **Prices and amounts are never taken from the browser.** Payments are confirmed only after checking Razorpay's signature *and* asking Razorpay; webhooks are verified against the raw body before anything is parsed, and stored so a redelivery is ignored.
- **No database transaction waits on Razorpay, email or WhatsApp.** They're queued in the transaction and called after it commits.
- **Photo files never pass through our servers on upload**, and every published image is re-encoded from pixels, so no camera metadata (GPS) can leak.
