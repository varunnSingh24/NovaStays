"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { displayPhone, phoneFromInput } from "@/features/messaging/provider";
import { EMAIL_SENT_NOTE, LINK_NOTICES, signInLinkTo } from "@/features/auth/sign-in-link";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { cx } from "@/ui/primitives";
import { OtpForm } from "@/ui/otp-form";

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/admin") ? next : "/account";
}

/** Guests: email code, or a WhatsApp code via the Send SMS hook (no SMS/DLT needed). */
export function GuestLogin() {
  const params = useSearchParams();
  const [method, setMethod] = useState<"email" | "whatsapp">("email");
  // Full page load after sign-in so the server renders with the new session.
  const done = () => window.location.assign(safeNext(params.get("next")));
  const notice = LINK_NOTICES[params.get("reason") ?? ""];

  return (
    <div className="flex flex-col gap-10">
      {notice ? (
        <p role="status" className="border-l border-accent pl-4 text-small text-muted">
          {notice}
        </p>
      ) : null}
      <div role="tablist" aria-label="Sign-in method" className="flex gap-8 border-b border-base-line">
        {(["email", "whatsapp"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            type="button"
            aria-selected={method === m}
            onClick={() => setMethod(m)}
            className={cx(
              "label -mb-px border-b pb-3 transition-colors",
              method === m ? "border-accent text-text" : "border-transparent text-muted hover:text-text",
            )}
          >
            {m === "email" ? "Email" : "WhatsApp"}
          </button>
        ))}
      </div>

      {method === "email" ? (
        <OtpForm
          key="email"
          identifierLabel="Email"
          identifierType="email"
          sentNote={EMAIL_SENT_NOTE}
          send={async (email) => {
            const { error } = await supabaseBrowser().auth.signInWithOtp({
              email,
              options: { shouldCreateUser: true, emailRedirectTo: signInLinkTo(safeNext(params.get("next"))) },
            });
            return error ? (error.status === 429 ? "Too many attempts. Wait a minute and try again." : "We couldn't send a code to that address.") : null;
          }}
          verify={async (email, token) => {
            const { error } = await supabaseBrowser().auth.verifyOtp({ email, token, type: "email" });
            return error ? "That code didn't work. Check it, or request a new one." : null;
          }}
          onVerified={done}
        />
      ) : (
        <OtpForm
          key="whatsapp"
          identifierLabel="WhatsApp number"
          identifierType="tel"
          identifierHint="Include the country code. We'll send the code on WhatsApp."
          initialIdentifier="+91 "
          send={async (raw) => {
            let phone: string;
            try {
              phone = phoneFromInput(raw);
            } catch {
              return "Enter the number with its country code, e.g. +91 98765 43210.";
            }
            const { error } = await supabaseBrowser().auth.signInWithOtp({ phone });
            return error ? error.message || "We couldn't send a code on WhatsApp. Try email instead." : null;
          }}
          verify={async (raw, token) => {
            const { error } = await supabaseBrowser().auth.verifyOtp({ phone: phoneFromInput(raw), token, type: "sms" });
            return error ? "That code didn't work. Check it, or request a new one." : null;
          }}
          onVerified={done}
          display={(raw) => {
            try {
              return displayPhone(phoneFromInput(raw));
            } catch {
              return raw;
            }
          }}
        />
      )}
    </div>
  );
}
