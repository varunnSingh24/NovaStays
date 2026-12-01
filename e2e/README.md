# Browser tests against a local Supabase stand-in

These run the real admin in Chromium against real Supabase **auth** (GoTrue)
and **storage** (storage-api), so they need no cloud project.

1. Postgres 16 on `localhost:55432`, database `nova_dev`, superuser `postgres` (trust auth).
2. `SUPABASE_SEND_SMS_HOOK_SECRET=… e2e/local-stack/up.sh`, then put the printed keys in `.env.local`.
3. `npx prisma migrate deploy && npm run db:seed && npm run admin:grant -- owner@urbannova.test OWNER && npm run admin:grant -- manager@urbannova.test MANAGER`
4. `npm run dev`, then in another terminal:
   ```
   node e2e/admin-a.cjs <shots-dir>
   node e2e/admin-b.cjs <shots-dir> <photos-dir> <unit-id>
   node e2e/admin-c.cjs <shots-dir> <photos-dir> <unit-id> <state-dir>
   node e2e/admin-d.cjs <shots-dir>
   node e2e/residence.cjs <shots-dir> [slug]
   node e2e/checkout.cjs <shots-dir> <dev-server-log> <fixtures-dir> [slug]
   ```
   `checkout` (Phase 5) reserves, signs in by email code, saves details, verifies the phone by WhatsApp code (read from the dev server's log, where the console messaging provider prints it), uploads an ID (the fixtures folder needs a real `test-id.jpg` and a non-image `fake.jpg`), applies an offer code, files Form C, and lets the hold expire. It resets local rate limits first.
   `residence` (Phase 4) is the guest's view of a property page: booking card and server quote, gallery, phone bottom sheet, and the Collection → hero morph.
   `admin-d` (Phase 3) covers the homepage editor and reviews as a manager. It needs no unpublished homepage drafts when it starts, and leaves the homepage as it found it.

What they cover is listed at the top of each run's output. In Phase 9 they move
into the Playwright suite that runs in CI against `supabase start`.
