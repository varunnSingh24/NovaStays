# Urban Nova Stays

The direct-booking website for Urban Nova Stays: 10 luxury flats and 1 studio. Guests browse the residences, check live availability, register, pay through Razorpay and get a confirmation, all on this site.

**Current phase: 5 (booking engine) complete, waiting for review.** Phase 6, payments (Razorpay) and notifications, is next. Guests can reserve, and complete checkout up to the payment step.

| Document | What's in it |
|---|---|
| [`docs/PLAN.md`](docs/PLAN.md) | Architecture, booking engine, photo pipeline, security, phases |
| [`docs/MOTION_SPEC.md`](docs/MOTION_SPEC.md) | The scroll experience, chapter by chapter |
| [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md) | One-time Supabase setup, step by step |
| [`.env.example`](.env.example) | Every environment variable, explained |
| [`e2e/README.md`](e2e/README.md) | Browser tests against a local Supabase stand-in |

## Stack
Next.js 16 (App Router, Cache Components) · TypeScript · Tailwind CSS 4 · Prisma 7 on Supabase Postgres · Supabase Auth and Storage · GSAP + ScrollTrigger and Lenis (motion) · three.js via React Three Fiber (WebGL) · Zod · Vitest. Razorpay and messaging arrive in later phases (see the plan).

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
**/admin/homepage** lists every chapter, 00 to 09 and the footer.

- **Copy and photos are drafts.** Typing saves a draft (about a second later); choosing photos for a chapter's slots does too. **Open preview ↗** shows the homepage with every draft in place. **Publish** makes them all live at once; **Discard drafts** throws them away.
- **Shown / Hidden** turns a chapter on or off on the live page straight away. So does the **featured residence** for the floor-plan chapter (only residences with a floor plan are offered).
- **Placeholder copy** like `[Noon line]` is marked "Needs info" and never appears on the live page; it shows, marked, in the preview. A chapter with nothing real to say stays hidden.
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
4. **Pay** arrives in Phase 6. Until then a hold simply expires after 15 minutes.

ID files go straight from the guest's browser to a **private** storage bucket (never through the website's server), are checked for their real file type, and are **deleted automatically** after check-out plus the retention days in Settings (30 by default), or a day after a hold lapses. Passport and visa numbers are stored encrypted. Unpaid holds expire every minute (`/api/cron/run-jobs`); expired ID files are deleted daily (`/api/cron/purge`).

Offer codes (the `Coupon` table; an admin screen for them comes in Phase 7) are checked and priced on the server, and attempts are rate-limited so codes can't be guessed.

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
`vercel.json` runs `/api/cron/run-jobs` every minute (photo-processing retries) and `/api/cron/purge` daily (empties Trash items older than 30 days; properties with bookings are never purged). Both require `CRON_SECRET`. Every-minute cron needs Vercel Pro. On Hobby, photos still process immediately after upload, and only retries wait.

## Rules this codebase keeps
- **The database makes double-booking impossible**, not the app code. See `prisma/migrations/*_booking_integrity`. The integration tests attack it with concurrent transactions.
- **Every new table needs row-level security.** A test fails if one is missing.
- **Money is integer paise.** Dates are calendar dates in IST, and stays are `[checkIn, checkOut)`.
- **No invented business facts.** Anything unknown is a placeholder flagged "Needs info" in the admin.
- **Every admin page, Server Function and API route checks the role on the server.** The proxy only handles redirects.
- **Every admin change writes an audit-log entry** in the same transaction as the change.
- **Photo files never pass through our servers on upload**, and every published image is re-encoded from pixels, so no camera metadata (GPS) can leak.
