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
   ```

What they cover is listed at the top of each run's output. In Phase 9 they move
into the Playwright suite that runs in CI against `supabase start`.
