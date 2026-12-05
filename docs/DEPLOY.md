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

### 1. Supabase (15 minutes)
1. supabase.com → **New project**. Region: **Mumbai (ap-south-1)**. Save the database password in your password manager.
2. Follow [`SUPABASE_SETUP.md`](SUPABASE_SETUP.md) **step 4** (sign-in by emailed code: the email templates) and **step 6** (two-step verification). Everything else in that guide is covered below without a terminal: the tables are created by the first deploy, and phone sign-in is step 6 here.

### 2. Secrets
Five random secrets. No terminal needed: in any browser tab press F12 (or Cmd-Option-J on a Mac), open **Console**, paste this and press Enter (Chrome may first ask you to type `allow pasting`):

```js
const r=n=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n))));console.log(`ADMIN_SESSION_SECRET=${r(48)}\nBOOKING_SESSION_SECRET=${r(48)}\nPII_ENCRYPTION_KEY=${r(32)}\nCRON_SECRET=${r(32).replace(/[^A-Za-z0-9]/g,"")}\nRATE_LIMIT_SALT=${r(24)}`)
```

**On a Mac, Terminal is easier** (Cmd-Space, "Terminal"), and gives the same five lines:

```bash
echo "ADMIN_SESSION_SECRET=$(openssl rand -base64 48)"; echo "BOOKING_SESSION_SECRET=$(openssl rand -base64 48)"; echo "PII_ENCRYPTION_KEY=$(openssl rand -base64 32)"; echo "CRON_SECRET=$(openssl rand -hex 32)"; echo "RATE_LIMIT_SALT=$(openssl rand -hex 24)"
```

(Safari only shows its console after Settings → Advanced → "Show features for web developers"; then Cmd-Option-C.)

Copy the five lines into your password manager. They're made in your browser and never leave it. **Never change `PII_ENCRYPTION_KEY`** once guests have filled in Form C: it unlocks the stored passport numbers.

### 3. Vercel
1. **Add New → Project**, import the GitHub repository. Vercel recognises Next.js. The build command is already set in `vercel.json`: every deploy brings the database up to date first and, on the very first deploy, loads the starting placeholders. A failed migration stops the deploy.
2. **Easiest: connect Supabase to Vercel** (Vercel → your project → **Storage** or **Integrations** → Supabase → connect your project). That adds the database and Supabase variables for you, under the integration's own names (`POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`…), which the site reads automatically (`src/lib/env-aliases.ts`). Then you only add the lines below that the integration doesn't: the five secrets, `NEXT_PUBLIC_SITE_URL`, `TEST_SITE`, `EMAIL_PROVIDER`, `MESSAGING_PROVIDER` and, later, Razorpay's. If a deploy then fails with "Can't reach database server", also add `DIRECT_URL` with the **Session pooler** string from Supabase's **Connect** button.

   **Or set everything yourself:** open **Environment Variables** and paste this block (Vercel accepts a whole `.env` block pasted into the first field), with your values filled in:

```
DATABASE_URL=
DIRECT_URL=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
ADMIN_SESSION_SECRET=
BOOKING_SESSION_SECRET=
PII_ENCRYPTION_KEY=
CRON_SECRET=
RATE_LIMIT_SALT=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
NEXT_PUBLIC_SITE_URL=https://<your-project>.vercel.app
TEST_SITE=1
EMAIL_PROVIDER=console
MESSAGING_PROVIDER=console
```

| Variable | Where it comes from |
|---|---|
| `DATABASE_URL`, `DIRECT_URL` | Supabase → **Connect** (top of the project): *Transaction pooler* and *Session pooler* strings, with your database password in place of `[YOUR-PASSWORD]` |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → Data API (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API Keys |
| The five secrets | Step 2 |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay Dashboard in **Test mode** → Account & Settings → API keys (`rzp_test_…`). Test mode works before KYC. |
| `RAZORPAY_WEBHOOK_SECRET` | Make one up (any 16+ characters); you'll type the same into Razorpay in step 5 |
| `NEXT_PUBLIC_SITE_URL` | Your Vercel address. If Vercel gives a different one than you guessed, correct it after the first deploy and redeploy |

`.env.example` explains every variable. **Never set** `RAZORPAY_API_BASE` or `NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL` online: they exist only to point local development at the stand-in gateway.

3. **Settings → Functions → Region**: Mumbai (`bom1`), next to the database (or set it after the first deploy and redeploy).
4. **Deploy.** The first build takes a few minutes.

### 4. Your owner account
1. Open `https://<your-site>/account/login` and sign in with your email. Use the same email as your Supabase account: until you connect Resend (step 7), Supabase only emails members of your Supabase organisation.
2. Supabase → **SQL Editor**, run (with your email):

```sql
update "Profile" set role = 'OWNER', "mfaRequired" = true where email = 'you@example.com';
```

3. Open `https://<your-site>/admin/login`, sign in again, and scan the QR code with an authenticator app (Google Authenticator, 1Password, Authy). You're in the admin.

### 5. Razorpay test mode
1. **Account & Settings → Payment capture**: automatic.
2. **Webhooks → Add**:
   - URL: `https://<your-site>/api/webhooks/razorpay`
   - Secret: your `RAZORPAY_WEBHOOK_SECRET`
   - Events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`

### 6. Phone verification by WhatsApp code (checkout needs it)
1. Supabase → **Authentication → Sign In / Providers → Phone**: enable.
2. Supabase → **Authentication → Hooks → Send SMS hook**:
   - Type: HTTPS
   - URL: `https://<your-site>/api/auth/send-otp-hook`
   - **Generate secret**: put it in Vercel as `SUPABASE_SEND_SMS_HOOK_SECRET`, then redeploy.

With `MESSAGING_PROVIDER=console`, the code isn't sent by WhatsApp: open Vercel → your project → **Logs**, and look for `OTP for +91…`.

### 7. Optional: emails to other testers
Supabase's built-in email reaches only your own organisation, a few an hour. To let others sign in, create a free [Resend](https://resend.com) account with your domain verified and enter it as Supabase's SMTP (`SUPABASE_SETUP.md` step 4). Booking confirmations stay in the Vercel logs while `EMAIL_PROVIDER=console`; set `EMAIL_PROVIDER=resend` with `RESEND_API_KEY` and `EMAIL_FROM` to send them.

**What `TEST_SITE=1` does:**
- The site is never indexed by search engines.
- A banner on every page says it's a test site.
- The `console` email and WhatsApp providers are allowed online, so codes and messages appear in **Vercel → your project → Logs** instead of being sent. Look for `OTP for +91…` to verify a phone number at checkout.

Remove it on the real site; the site then refuses to run with the console providers.

### 8. Try it
1. **Admin → Properties**: publish a residence (it needs a nightly rate and a cover photo).
2. Book it, verify your phone with the code from the logs, upload any ID image, and pay with Razorpay's test card or the test UPI ID `success@razorpay`.
3. Cancel from **Your stays**, and watch the refund and credit note appear in the admin.

### 9. Check it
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
- [ ] **Vercel Pro** (required for a commercial site) and **every-minute jobs** (see Scheduled jobs below).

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

## Scheduled jobs (decision #9)
`vercel.json` runs each job once a day, which works on every Vercel plan (the free plan refuses deploys with anything more frequent). That's enough for a test site: confirmations, refunds and invoices happen at once anyway.

For the real site, the every-minute job (reminders, retries, hold expiry) and the 10-minute one (lost webhooks, calendar sync) should run more often. Two ways:

- **Supabase `pg_cron` (free, any Vercel plan).** In **Database → Extensions**, turn on `pg_cron` and `pg_net`. Then run this in the SQL editor, with your domain and `CRON_SECRET` (better: keep the secret in **Vault** and read it there):

```sql
select cron.schedule('uns-run-jobs', '* * * * *',
  $$ select net.http_get(url := 'https://yourdomain.com/api/cron/run-jobs', headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'), timeout_milliseconds := 60000) $$);
select cron.schedule('uns-reconcile', '*/10 * * * *',
  $$ select net.http_get(url := 'https://yourdomain.com/api/cron/reconcile', headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'), timeout_milliseconds := 60000) $$);
```

The daily runs in `vercel.json` can stay: running a job twice is harmless.

- **Vercel Pro.** Change the schedules in `vercel.json` to `* * * * *` (run-jobs) and `*/10 * * * *` (reconcile).

## If something goes wrong
| Symptom | Where to look |
|---|---|
| A payment went through but the booking isn't confirmed | Razorpay → Webhooks → deliveries (the URL and secret must match). The 10-minute reconcile job catches it anyway. |
| Emails or WhatsApp not arriving | The booking's Messages list in Admin shows the error; `/api/health` with the cron secret shows failed messages. |
| Sign-in codes not arriving | Supabase → Authentication → Logs; for WhatsApp, the hook URL and secret. |
| "Something went wrong" pages | Vercel → Logs; the page shows a reference that matches the log entry. |
| A refund failed | Admin → the booking → Refunds → Retry (often the Razorpay balance was too low). |
