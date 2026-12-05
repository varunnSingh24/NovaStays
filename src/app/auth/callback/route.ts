import { isAuthPKCECodeVerifierMissingError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { AFTER_SIGN_IN_COOKIE, afterSignIn, loginPageFor } from "@/features/auth/sign-in-link";
import { supabaseServer } from "@/lib/supabase/server";

/**
 * Where a sign-in email's link lands (see features/auth/sign-in-link.ts).
 * Swaps the one-time code in the URL for a session, then carries on to `next`.
 * Admin pages still check the role and two-step verification themselves.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = afterSignIn(url.searchParams.get("next") ?? decode(request.cookies.get(AFTER_SIGN_IN_COOKIE)?.value));

  const go = (to: URL) => {
    const res = NextResponse.redirect(to);
    res.cookies.set(AFTER_SIGN_IN_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  };
  const back = (reason: string) => {
    const to = new URL(loginPageFor(next), url.origin);
    to.searchParams.set("reason", reason);
    to.searchParams.set("next", next);
    return go(to);
  };

  const code = url.searchParams.get("code");
  // No code: Supabase sent the visitor back with an error (an expired or used link).
  if (!code) return back("link");

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return back(isAuthPKCECodeVerifierMissingError(error) ? "link-browser" : "link");
  return go(new URL(next, url.origin));
}

function decode(v: string | undefined) {
  try {
    return v ? decodeURIComponent(v) : null;
  } catch {
    return null;
  }
}
