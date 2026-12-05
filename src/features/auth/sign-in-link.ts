/**
 * Signing in from the link in a sign-in email (as well as by typing its code).
 *
 * Supabase's standard emails carry a link, and its templates can only be
 * changed once your own email sender is connected. So both work: the login
 * forms ask Supabase to send the link back to /auth/callback, which finishes
 * the sign-in and goes on to where the person was headed.
 *
 * Where to go afterwards travels two ways: in the link (when /auth/callback is
 * in Supabase's Redirect URLs) and in a short-lived cookie (when it isn't and
 * Supabase falls back to the Site URL, which the proxy forwards here).
 *
 * The link only works in the browser it was asked for in: Supabase uses PKCE,
 * and the matching half of the secret is a cookie in that browser.
 */

export const AFTER_SIGN_IN_COOKIE = "uns_after_sign_in";

/** A path on this site to go to after signing in, or the account page. Never another site. */
export function afterSignIn(next: string | null | undefined): string {
  return typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : "/account";
}

/** Where the login page sends someone back to, with a reason it can explain. */
export function loginPageFor(next: string) {
  return next.startsWith("/admin") ? "/admin/login" : "/account/login";
}

/** Reasons a link sign-in didn't work, as the login pages say them. */
export const LINK_NOTICES: Record<string, string> = {
  link: "That sign-in link didn't work. It may have expired or already been used. Ask for a new one.",
  "link-browser": "Open the sign-in link in the same browser you asked for it in, or type the code instead.",
};

/** Under "We sent a code to …": Supabase's standard email has a link, one set up with {{ .Token }} a code. Either works. */
export const EMAIL_SENT_NOTE = "Type the code from the email, or open its sign-in link in this browser.";

/** Browser only: the address Supabase should link back to, and remember `next` for the callback. */
export function signInLinkTo(next: string): string {
  const path = afterSignIn(next);
  const secure = location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${AFTER_SIGN_IN_COOKIE}=${encodeURIComponent(path)}; path=/; max-age=3600; samesite=lax${secure}`;
  return `${location.origin}/auth/callback?next=${encodeURIComponent(path)}`;
}
