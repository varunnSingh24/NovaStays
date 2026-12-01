# Putting the site online

Two ways to go online, with the same code:

- **A test site** you can click through and share, with Razorpay test payments and no real money (about 40 minutes, all on free plans).
- **The real site**, once your details are in, the legal pages are reviewed and Razorpay has approved your account.

Do the test site first. It becomes the real site later by changing settings, not code.

---

## What you need

| Service | For | Plan |
|---|---|---|
| [Supabase](https://supabase.com) | Database, sign-in, photo and ID storage | Free for a test site. **Pro** for the real site (the free plan pauses after a week without visitors, and Pro adds daily backups) |
| [Vercel](https://vercel.com) | Hosting the website, scheduled jobs | Hobby (free) for a test site. **Pro** for the real site: the free plan doesn't allow commercial sites, and every-minute jobs need Pro |
| [Razorpay](https://razorpay.com) | Payments | Test keys straight away; live keys after KYC |
| [Resend](https://resend.com) | Emails (confirmations, sign-in codes) | Free up to a few thousand a month |
| Meta WhatsApp Business | WhatsApp codes and messages | Pay per conversation; templates need Meta's approval |
| A domain | Your address on the web | Any registrar |

Prices change: check each pricing page.

---

## A. Test site

### 1. Supabase (20 minutes)
Follow [`SUPABASE_SETUP.md`](SUPABASE_SETUP.md) steps 1–7. For a test site you can skip the WhatsApp part of step 5 (see the test-site switch below).

Supabase's built-in email only sends to members of your Supabase organisation, a few per hour. For other testers to sign in, either add them to the organisation, or set up Resend as Supabase's SMTP (step 4 of the setup guide).

### 2. Secrets
Run each once and keep the output in a password manager:

```bash
openssl rand -base64 48
```
(`ADMIN_SESSION_SECRET`, and again for `BOOKING_SESSION_SECRET`)

```bash
openssl rand -base64 32
```
(`PII_ENCRYPTION_KEY`. Never change it once guests have filled in Form C: it unlocks the stored passport numbers.)

```bash
openssl rand -hex 32
```
(`CRON_SECRET`, and again for `RATE_LIMIT_SALT`)

### 3. Vercel
1. **Add New → Project**, import the GitHub repository. Vercel recognises Next.js.
2. **Build Command**: `npm run db:migrate && npm run build`. Every deploy then brings the database up to date first, and a failed migration stops the deploy.
3. **Settings → Functions → Region**: Mumbai (`bom1`), next to the database.
4. **Settings → Environment Variables**: add the variables below.

| Variable | Test site value |
|---|---|
| `DATABASE_URL`, `DIRECT_URL` | From Supabase (transaction pooler, session pooler) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | From Supabase |
| `SUPABASE_SEND_SMS_HOOK_SECRET` | From Supabase's Send SMS hook (`v1,whsec_…`) |
| `ADMIN_SESSION_SECRET`, `BOOKING_SESSION_SECRET`, `PII_ENCRYPTION_KEY`, `CRON_SECRET`, `RATE_LIMIT_SALT` | The secrets from step 2 |
| `NEXT_PUBLIC_SITE_URL` | `https://<your-project>.vercel.app` (your domain later) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay **test** keys (`rzp_test_…`) |
| `RAZORPAY_WEBHOOK_SECRET` | Any secret you choose (also typed into Razorpay, step 4) |
| `TEST_SITE` | `1` |
| `EMAIL_PROVIDER` | `console` (or `resend` with the Resend variables) |
| `MESSAGING_PROVIDER` | `console` (or `meta` with the WhatsApp variables) |

`.env.example` explains every variable. **Never set** `RAZORPAY_API_BASE` or `NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL` online: they exist only to point local development at the stand-in gateway.

5. **Deploy.** Then, once, from your computer (with the same database variables in `.env.local`):

```bash
npm run db:seed
```
```bash
npm run admin:grant -- you@example.com OWNER
```

**What `TEST_SITE=1` does:**
- The site is never indexed by search engines.
- A banner on every page says it's a test site.
- The `console` email and WhatsApp providers are allowed online, so codes and messages appear in **Vercel → your project → Logs** instead of being sent. Look for `OTP for +91…` to verify a phone number at checkout.

Remove it on the real site; the site then refuses to run with the console providers.

### 4. Razorpay test mode
1. **Account & Settings → Payment capture**: automatic.
2. **Webhooks → Add**:
   - URL: `https://<your-site>/api/webhooks/razorpay`
   - Secret: your `RAZORPAY_WEBHOOK_SECRET`
   - Events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`
3. Book with Razorpay's test card or test UPI ID (`success@razorpay`). Cancel from Your stays and watch the refund arrive.

### 5. Check it
Open:

```
https://<your-site>/api/health
```

It should say `"database":"up"`. To see which settings are missing and whether jobs are keeping up, call it with your cron secret:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<your-site>/api/health
```

---

## B. The real site

### Before you switch
- [ ] **Admin → Settings**: legal name, address, GSTIN, phone, WhatsApp, email, check-in times, default cancellation policy, alert recipients. The Overview stops listing "Needs info" when they're done.
- [ ] **Admin → Properties**: every residence's details, photos, rates and rules; published.
- [ ] **Admin → Rates → GST slabs**: confirmed with your CA and saved.
- [ ] **Admin → Legal pages**: reviewed by your lawyer and each marked reviewed.
- [ ] **Resend**: your domain verified (it gives you DNS records), `EMAIL_FROM` on that domain. Also set as Supabase's SMTP.
- [ ] **WhatsApp**: every template in the README approved in WhatsApp Manager; `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` (a permanent system-user token).
- [ ] **Razorpay KYC** approved. Razorpay checks that the site shows terms, privacy, refund policy and contact details, which it now does.
- [ ] **Cloudflare Turnstile** site and secret keys (bot check on Reserve).
- [ ] **Supabase Pro**, with point-in-time recovery if you want restores to any minute.
- [ ] **Vercel Pro** (the every-minute job: reminders, retries, hold expiry).

### Switch
1. Your domain in **Vercel → Settings → Domains**, and the DNS records it shows at your registrar.
2. Change these environment variables (Production only):

| Variable | Real site |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://yourdomain.com` |
| `TEST_SITE` | delete it |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | **live** keys |
| `RAZORPAY_WEBHOOK_SECRET` | the secret of the **live-mode** webhook (create it again in live mode, same URL and events) |
| `EMAIL_PROVIDER` | `resend`, plus `RESEND_API_KEY`, `EMAIL_FROM` |
| `MESSAGING_PROVIDER` | `meta`, plus the WhatsApp variables |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | from Cloudflare |

3. In Supabase:
   - **Authentication → URL Configuration**: Site URL set to your domain.
   - **Hooks → Send SMS**: URL set to `https://yourdomain.com/api/auth/send-otp-hook`.
4. Redeploy. `NEXT_PUBLIC_` values are fixed when the site builds, so a redeploy is needed.
5. From your computer, with the production variables pulled (`vercel env pull .env.production.local`):

```bash
npm run check:env
```

It lists anything missing or risky (test keys on the real site, the local gateway still set, the console providers). Fix each, then redeploy.

### First day
- [ ] Make a real booking for one night at a small price you set for the test, pay with your own card or UPI, then cancel it. Check the confirmation and refund emails, the WhatsApp messages, the invoice and its credit note.
- [ ] **Google Search Console**: add the domain and submit `https://yourdomain.com/sitemap.xml`.
- [ ] An uptime monitor (UptimeRobot, Better Stack or similar) on `https://yourdomain.com/api/health`.
- [ ] If a residence is on Airbnb or Booking.com: **Admin → Calendar → Other channels**. Give them this site's link, and paste theirs.

### Every day
**Admin → Overview** lists what needs you:
- Form C due
- failed refunds
- unpaid phone bookings
- calendar clashes
- messages that didn't send

---

## Scheduled jobs without Vercel Pro (decision #9)
Supabase can call the jobs instead. In **Database → Extensions**, turn on `pg_cron` and `pg_net`. Then run this in the SQL editor, with your domain and `CRON_SECRET` (better: keep the secret in **Vault** and read it there):

```sql
select cron.schedule('uns-run-jobs', '* * * * *',
  $$ select net.http_get(url := 'https://yourdomain.com/api/cron/run-jobs', headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'), timeout_milliseconds := 60000) $$);
select cron.schedule('uns-reconcile', '*/10 * * * *',
  $$ select net.http_get(url := 'https://yourdomain.com/api/cron/reconcile', headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'), timeout_milliseconds := 60000) $$);
select cron.schedule('uns-purge', '17 21 * * *',
  $$ select net.http_get(url := 'https://yourdomain.com/api/cron/purge', headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'), timeout_milliseconds := 60000) $$);
```

Then remove the `crons` block from `vercel.json`, so the jobs don't run twice. Either way the site stays correct: confirmations, refunds and invoices happen at once, and only reminders, retries and clean-up wait for the next run.

## If something goes wrong
| Symptom | Where to look |
|---|---|
| A payment went through but the booking isn't confirmed | Razorpay → Webhooks → deliveries (the URL and secret must match). The 10-minute reconcile job catches it anyway. |
| Emails or WhatsApp not arriving | The booking's Messages list in Admin shows the error; `/api/health` with the cron secret shows failed messages. |
| Sign-in codes not arriving | Supabase → Authentication → Logs; for WhatsApp, the hook URL and secret. |
| "Something went wrong" pages | Vercel → Logs; the page shows a reference that matches the log entry. |
| A refund failed | Admin → the booking → Refunds → Retry (often the Razorpay balance was too low). |
