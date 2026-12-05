"use client";

import { useSearchParams } from "next/navigation";
import { EMAIL_SENT_NOTE, LINK_NOTICES, signInLinkTo } from "@/features/auth/sign-in-link";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { OtpForm } from "@/ui/otp-form";

const notices: Record<string, string> = {
  idle: "You were signed out after a quiet spell. Sign in again to continue.",
  session: "Your session ended. Sign in again to continue.",
  "signed-out": "Signed out.",
  ...LINK_NOTICES,
};

function safeNext(next: string | null) {
  return next && next.startsWith("/admin") && !next.startsWith("//") ? next : "/admin";
}

export function AdminLoginForm() {
  const params = useSearchParams();
  const notice = params.get("error") === "not-admin"
    ? "This account doesn't have admin access. Ask the owner to grant it."
    : notices[params.get("reason") ?? ""];

  return (
    <div className="flex flex-col gap-10">
      {notice ? (
        <p role="status" className="border-l border-accent pl-4 text-small text-muted">
          {notice}
        </p>
      ) : null}
      <OtpForm
        identifierLabel="Email"
        identifierType="email"
        identifierHint="We'll email you a way to sign in."
        sentNote={EMAIL_SENT_NOTE}
        send={async (email) => {
          const { error } = await supabaseBrowser().auth.signInWithOtp({
            email,
            // Admin sign-in never creates accounts. Admins are granted with `npm run admin:grant`.
            options: { shouldCreateUser: false, emailRedirectTo: signInLinkTo(safeNext(params.get("next"))) },
          });
          if (!error) return null;
          // Don't reveal whether the address exists.
          return error.status === 429 ? "Too many attempts. Wait a minute and try again." : "We couldn't send a code to that address.";
        }}
        verify={async (email, token) => {
          const { error } = await supabaseBrowser().auth.verifyOtp({ email, token, type: "email" });
          return error ? "That code didn't work. Check it, or request a new one." : null;
        }}
        // Full page load after the session changes: fresh server render with the
        // new cookies, nothing stale left in the client router cache.
        onVerified={() => window.location.assign(safeNext(params.get("next")))}
      />
    </div>
  );
}
