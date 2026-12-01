/**
 * TEST_SITE=1 marks a deployment as a test site (Razorpay test keys, shared
 * with people trying it out). It is never indexed, shows a banner saying so,
 * and allows the "console" email and WhatsApp providers in production, so
 * sign-in codes and messages can be read in the hosting logs before Resend
 * and Meta are set up. Never set it on the real site.
 */
export const isTestSite = () => process.env.TEST_SITE === "1";

/** The console providers print instead of sending: fine in development and on a test site, refused on the real site. */
export const consoleProvidersAllowed = () => process.env.NODE_ENV !== "production" || isTestSite();
