import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_SEEN_COOKIE, checkSeen, signSeen } from "@/features/auth/idle";
import { applyEnvAliases } from "@/lib/env-aliases";

applyEnvAliases();

/**
 * Runs before /admin and /account routes:
 *   1. Refreshes the Supabase session cookie (keeps sign-ins alive).
 *   2. Sends visitors with no session to the right login page.
 *   3. Enforces the admin idle timeout.
 *   4. Forwards a sign-in link that landed on the home page to /auth/callback.
 *
 * This is a convenience layer, NOT the security boundary. Every admin page,
 * Server Function and route handler calls requireAdmin() itself, because a
 * matcher change could silently skip a route here (see Next.js proxy docs).
 */

const PUBLIC_ADMIN_PATHS = ["/admin/login"];
const PUBLIC_ACCOUNT_PATHS = ["/account/login"];

export async function proxy(request: NextRequest) {
  // A sign-in link that Supabase sent to the Site URL (when /auth/callback isn't
  // in its Redirect URLs) arrives as /?code=…: finish signing in there.
  if (request.nextUrl.pathname === "/" && request.nextUrl.searchParams.has("code")) {
    const to = new URL("/auth/callback", request.url);
    to.searchParams.set("code", request.nextUrl.searchParams.get("code")!);
    return NextResponse.redirect(to);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    // Supabase isn't configured yet (fresh clone): show a clear message, not a crash loop.
    return new NextResponse("Supabase is not configured. Copy .env.example to .env.local and fill in the Supabase keys.", {
      status: 503,
    });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      },
    },
  });

  // getClaims() verifies the JWT signature, so a forged cookie fails here.
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  const path = request.nextUrl.pathname;

  const redirect = (to: string, reason?: string) => {
    const target = new URL(to, request.url);
    if (reason) target.searchParams.set("reason", reason);
    if (!to.includes("next=")) target.searchParams.set("next", path + request.nextUrl.search);
    const res = NextResponse.redirect(target);
    for (const c of response.cookies.getAll()) res.cookies.set(c);
    return res;
  };

  if (path.startsWith("/admin")) {
    if (PUBLIC_ADMIN_PATHS.some((p) => path.startsWith(p))) return response;
    if (!userId) return redirect("/admin/login");

    const secret = process.env.ADMIN_SESSION_SECRET;
    if (secret) {
      const idleMs = Number(process.env.ADMIN_IDLE_MINUTES ?? 30) * 60_000;
      const now = Date.now();
      const seen = await checkSeen(secret, request.cookies.get(ADMIN_SEEN_COOKIE)?.value, userId, now, idleMs);
      // "missing" right after login is normal: the login page sets it. Anything else = sign out.
      if (!seen.valid && seen.reason !== "missing") {
        await supabase.auth.signOut({ scope: "local" });
        const res = redirect("/admin/login", seen.reason === "expired" ? "idle" : "session");
        // Must name the path the cookie was set on, or the bad cookie survives and
        // signs the admin straight out again after their next sign-in.
        res.cookies.set(ADMIN_SEEN_COOKIE, "", { path: "/admin", maxAge: 0 });
        return res;
      }
      response.cookies.set(ADMIN_SEEN_COOKIE, await signSeen(secret, userId, now), {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/admin",
      });
    }
    return response;
  }

  if (path.startsWith("/account")) {
    if (PUBLIC_ACCOUNT_PATHS.some((p) => path.startsWith(p))) return response;
    if (!userId) return redirect("/account/login");
  }

  return response;
}

export const config = {
  matcher: ["/admin/:path*", "/account/:path*", { source: "/", has: [{ type: "query", key: "code" }] }],
};
