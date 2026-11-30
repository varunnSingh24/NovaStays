# Urban Nova Stays

The direct-booking website for Urban Nova Stays: 10 luxury flats and 1 studio. Guests browse the residences, check live availability, register, pay through Razorpay and get a confirmation, all on this site.

**Current phase: 1 (Foundations) complete, waiting for review.** Phase 2, the admin panel for properties and photos, is next.

| Document | What's in it |
|---|---|
| [`docs/PLAN.md`](docs/PLAN.md) | Architecture, booking engine, photo pipeline, security, phases |
| [`docs/MOTION_SPEC.md`](docs/MOTION_SPEC.md) | The scroll experience, chapter by chapter |
| [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md) | One-time Supabase setup, step by step |
| [`.env.example`](.env.example) | Every environment variable, explained |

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

## Rules this codebase keeps
- **The database makes double-booking impossible**, not the app code. See `prisma/migrations/*_booking_integrity`. The integration tests attack it with concurrent transactions.
- **Every new table needs row-level security.** A test fails if one is missing.
- **Money is integer paise.** Dates are calendar dates in IST, and stays are `[checkIn, checkOut)`.
- **No invented business facts.** Anything unknown is a placeholder flagged "Needs info" in the admin.
- **Every admin page, Server Function and API route checks the role on the server.** The proxy only handles redirects.
