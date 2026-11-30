# Urban Nova Stays

The direct-booking website for Urban Nova Stays: 10 luxury flats and 1 studio. Guests browse the residences, check live availability, register, pay through Razorpay and get a confirmation, all on this site.

**Current phase: 2 (Admin: properties and photos) complete, waiting for review.** Phase 3, the homepage experience, is next. You can load your real properties and photos now.

| Document | What's in it |
|---|---|
| [`docs/PLAN.md`](docs/PLAN.md) | Architecture, booking engine, photo pipeline, security, phases |
| [`docs/MOTION_SPEC.md`](docs/MOTION_SPEC.md) | The scroll experience, chapter by chapter |
| [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md) | One-time Supabase setup, step by step |
| [`.env.example`](.env.example) | Every environment variable, explained |
| [`e2e/README.md`](e2e/README.md) | Browser tests against a local Supabase stand-in |

## Stack
Next.js 16 (App Router, Cache Components) · TypeScript · Tailwind CSS 4 · Prisma 7 on Supabase Postgres · Supabase Auth and Storage · Zod · Vitest. Motion, WebGL, Razorpay and messaging arrive in later phases (see the plan).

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
