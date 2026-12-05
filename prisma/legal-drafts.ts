/**
 * Starting drafts for the legal pages, for your lawyer to review and edit in
 * Admin → Legal pages. They describe how this website actually works (holds,
 * payments, refunds, ID retention, the services it uses) and leave business
 * facts to {{tokens}} filled from Settings, so nothing here is invented.
 * The seed creates them once and never overwrites your edits.
 *
 * Tokens: {{businessName}} {{legalName}} {{address}} {{city}} {{email}} {{phone}}
 * {{whatsapp}} {{gstin}} {{checkInTime}} {{checkOutTime}} {{idRetentionDays}}
 * {{holdMinutes}} {{siteUrl}} — and on their own line: {{policies}} (every
 * cancellation policy in use) and {{residenceRules}} (each residence's rules).
 */
export const LEGAL_DRAFTS = [
  {
    slug: "terms",
    title: "Terms of booking",
    body: `These terms apply when you book a stay at a residence of {{businessName}} through {{siteUrl}}. The residences are operated by {{legalName}}, {{address}}.

## Your booking
- When you choose dates and press Reserve, the dates are held for you for {{holdMinutes}} minutes at the price shown. Nothing is charged while they are held.
- Your booking is confirmed only when your payment has been received and we have sent you a confirmation with a booking code. Until then, no contract for the stay exists.
- The price you pay is the price shown at checkout, including GST and any refundable deposit, broken down line by line. Prices for other dates or guests may differ.

## Payment
- Payments are processed by Razorpay. We do not see or store your card or bank details.
- If a payment reaches us after your hold has ended and the dates have been booked by someone else in the meantime, we refund it in full and the booking is not made.
- If you are charged twice for the same booking, the second payment is refunded in full.

## Who may stay
- The lead guest must be at least 18 years old and stay at the residence.
- Only the number of guests in the booking may stay overnight.
- Indian law requires us to see and keep a copy of a government photo ID for guests. Foreign nationals must provide their passport and visa, and we must report their stay to the Foreigners Regional Registration Office (Form C) within 24 hours of arrival.

## Arrival and departure
- Check-in is from {{checkInTime}} and check-out is by {{checkOutTime}} on the dates of your booking, unless your confirmation says otherwise.

## Cancellation
Cancellations and refunds follow the policy shown at booking and in your confirmation. See [Cancellation and refunds](/cancellation-refund).

## Your stay
- Please follow the [house rules](/house-rules) of your residence.
- You are responsible for damage caused during your stay beyond normal wear. Where a refundable deposit was collected, it may be used towards repairing such damage; any balance is refunded after check-out.
- We may end a stay without refund if the house rules are seriously or repeatedly broken, or if the residence is used unlawfully.

## If we have to cancel
If, for reasons beyond our control, we cannot provide the residence you booked, we will offer you a comparable residence if one is available, or refund everything you have paid.

## Liability
Nothing in these terms limits liability that cannot be limited under Indian law. Otherwise, our liability to you in connection with a booking is limited to the amount you paid for it.

## Law and disputes
These terms are governed by the laws of India. Disputes are subject to the jurisdiction of the courts at {{city}}.

## Contact
{{businessName}} · {{email}} · {{phone}} · GSTIN {{gstin}}`,
  },
  {
    slug: "privacy",
    title: "Privacy notice",
    body: `This notice explains how {{legalName}} ("we") handles your personal data when you use {{siteUrl}} and stay with us, under India's Digital Personal Data Protection Act, 2023.

## What we collect, and why
- **To make and manage your booking:** your name, email address, mobile number, postal address, nationality, dates, number of guests, arrival time and any requests you send. We need these to confirm your booking, contact you about it, and issue your GST invoice.
- **To register your stay as the law requires:** a copy of a government photo ID for Indian guests; for foreign nationals, passport and visa copies and the details required for Form C, which we submit to the Foreigners Regional Registration Office. Passport and visa numbers are stored encrypted.
- **To take payment:** Razorpay processes your payment. We receive the payment status, amount and method (for example "UPI"), never your card or bank details.
- **To keep the site secure:** a one-way hash of your connection address (not the address itself) to limit repeated attempts, and a bot check by Cloudflare Turnstile when you reserve.

## Consent
We ask for your consent before you upload ID documents, and record when you gave it. You can withdraw consent by contacting us; we may then be unable to host you, because the law requires ID for every stay.

## How long we keep it
- ID documents are deleted automatically {{idRetentionDays}} days after check-out, or one day after a hold that did not become a booking.
- Booking, payment and invoice records are kept for as long as Indian tax and accounting law requires.

## Who we share it with
Only these service providers, and only for the purposes above: Supabase (database, sign-in and file storage), Vercel (website hosting), Razorpay (payments), Resend (email), Meta (WhatsApp messages), Cloudflare (bot checks), Sentry (reports of website errors, with names, emails and phone numbers removed before they are sent). Foreign nationals' Form C details are submitted to the Foreigners Regional Registration Office. We do not sell your data or use it for advertising.

## Cookies
We use only the cookies the site needs to work: keeping you signed in, and remembering a hold you made in this browser. There are no advertising or tracking cookies, and no analytics that identify you.

## Your rights
You may ask to see the personal data we hold about you, to correct it, or to have it erased where the law allows. You may also nominate someone to exercise these rights for you. Write to {{email}}; we will reply within 30 days.

## Grievances
If you have a concern about how we handle your data, contact our grievance officer at {{email}}, {{address}}. If you are not satisfied with our response, you may complain to the Data Protection Board of India.`,
  },
  {
    slug: "cancellation-refund",
    title: "Cancellation and refunds",
    body: `You can cancel a confirmed booking from **Your stays** ([sign in](/account)), where you will see exactly what you get back before you confirm.

## How a refund is worked out
- The policy that applies is the one shown when you booked. It is saved with your booking, so later changes to our policies do not affect it.
- Time is counted to the check-in time on your check-in date, in India time.
- The policy's percentage applies to the stay: the nights and any extra-guest charges, less any offer, with their GST.
- If the policy refunds fees, the cleaning fee and its GST are refunded in full.
- A refundable deposit is always returned in full.
- You never get back more than you paid.

## The policies
{{policies}}

## When the money arrives
Refunds are made to the account you paid from, through Razorpay. Banks usually take 5–7 working days to show them. We email you when the refund has been sent.

## Late and duplicate payments
If your payment reaches us after your hold has ended and the dates have been booked by someone else, or if you are charged twice, we refund that payment in full automatically.

## If we have to cancel
If we cannot provide the residence you booked, you will be offered a comparable residence if one is available, or a full refund.

## Questions
{{email}} · {{phone}}`,
  },
  {
    slug: "house-rules",
    title: "House rules",
    body: `These rules help every guest, and our neighbours, enjoy the residences. Each residence's own rules are below.

## For every stay
- Every guest staying overnight must be included in the booking, and must show a government photo ID on arrival, as Indian law requires.
- Check-in is from {{checkInTime}} and check-out by {{checkOutTime}}, unless your confirmation says otherwise.
- Please tell us about any damage or breakage, so it can be put right before the next guest arrives.

{{residenceRules}}`,
  },
  {
    slug: "contact",
    title: "Contact",
    body: `## {{businessName}}
{{address}}

- Email: {{email}}
- Phone: {{phone}}
- WhatsApp: {{whatsapp}}

For an existing booking, please have your booking code to hand (it starts with UNS-). You can also see and manage your bookings in [Your stays](/account).

{{legalName}} · GSTIN {{gstin}}`,
  },
];
