# Supabase setup (one-time, about 20 minutes)

Do these in order. Each step says where in the Supabase dashboard to go.

## 1. Create the project
1. supabase.com → **New project**. Region: **Mumbai (ap-south-1)**, which is closest to your guests and keeps data in India.
2. Save the database password in your password manager.

## 2. Keys and connection strings → `.env.local`
- **Project Settings → API Keys**: copy the *publishable* key into `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and the *secret* key into `SUPABASE_SECRET_KEY`.
- **Project Settings → Database → Connection string**:
  - *Transaction pooler* (port 6543) → `DATABASE_URL`
  - *Session pooler* (port 5432) → `DIRECT_URL`
- Generate `ADMIN_SESSION_SECRET` with `openssl rand -base64 48`.

## 3. Create the tables
```bash
npm run db:migrate
```
```bash
npm run db:seed
```
This applies three migrations: the tables, the booking-integrity rules, and the storage buckets and policies. It then seeds the 11 placeholder residences.

## 4. Email sign-in (code or link)
1. **Authentication → Sign In / Providers → Email**: enabled, **Confirm email** on.
2. **Authentication → URL Configuration**: **Site URL** = your site (`https://<your-domain>`). Under **Redirect URLs** add `https://<your-domain>/auth/callback` (and `http://localhost:3000/**` for development). This is where the link in a sign-in email comes back to.
3. That's enough to sign in. With Supabase's own mailer, the email has a **link**: open it in the same browser you asked from and you're signed in. It only reaches members of your Supabase organisation, a few emails an hour.
4. **To email guests**, connect your own sender: **Authentication → Emails → SMTP settings** (Supabase only lets you edit the templates once this is on). With your own domain, use Resend: host `smtp.resend.com`, port 465, user `resend`, password = your Resend API key, sender `login@<your-domain>`. Without a domain, a Gmail address works too: host `smtp.gmail.com`, port 465, your address as user and sender, and a Google app password.
5. **Authentication → Emails → Templates**: in both **Magic link or OTP** and **Confirm sign up**, put a code in the email as well, so people on a phone can type it in another browser:
   ```html
   <p>Your Urban Nova Stays code is <strong>{{ .Token }}</strong></p>
   <p>Or <a href="{{ .ConfirmationURL }}">sign in with this link</a> in the browser you asked from.</p>
   <p>It expires in 10 minutes. If you didn't ask for it, ignore this email.</p>
   ```

## 5. Phone sign-in over WhatsApp (no SMS/DLT needed)
1. **Authentication → Sign In / Providers → Phone**: enable it. You don't need an SMS provider, because the hook replaces it.
2. **Authentication → Hooks → Send SMS hook**: type **HTTPS**, URL `https://<your-domain>/api/auth/send-otp-hook`. Click **Generate secret** and copy it into `SUPABASE_SEND_SMS_HOOK_SECRET`.
3. Meta side (WhatsApp Manager):
   - Create an **Authentication** template with a **Copy code** button, named as in `WHATSAPP_OTP_TEMPLATE` (default `otp_authentication`).
   - Create a permanent **System User** token, then fill in `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN`, and set `MESSAGING_PROVIDER=meta`.

Until Meta approves the template, keep `MESSAGING_PROVIDER=console` in development: codes print in the terminal running `npm run dev`. The hook needs a public HTTPS URL, so phone sign-in works on a Vercel preview or production, not on localhost.

## 6. Two-step verification (required for the OWNER)
**Authentication → Multi-Factor → TOTP (App Authenticator)**: enable both **enrolment** and **verification**.

## 7. Make yourself the owner
```bash
npm run admin:grant -- you@yourdomain.com OWNER
```
Then open `/admin/login`, enter your email, type the code you receive, and scan the QR code with your authenticator app. Add a manager the same way with `MANAGER`. To revoke access, grant `GUEST`.

## 8. Scheduled jobs (Vercel)
Add `CRON_SECRET` (any 32+ random characters, e.g. `openssl rand -base64 32`) to the Vercel project's environment variables. `vercel.json` already defines the jobs.

## 9. Check it worked
- `/admin` shows "11 residences. 11 need details."
- **Storage**: three buckets exist: `photos` (public), `originals` and `guest-docs` (private).
- **Table editor**: every table shows "RLS enabled".
- Upload a photo in **Properties → a property → Photos**. It should turn from a shimmer into the photo within a few seconds.
