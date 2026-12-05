"use client";

import { useEffect, useState, type FormEvent } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { Button, Field } from "@/ui/primitives";

type State =
  | { kind: "loading" }
  | { kind: "enroll"; factorId: string; qr: string; secret: string }
  | { kind: "challenge"; factorId: string }
  | { kind: "error"; message: string };

export function MfaFlow() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mfa = supabaseBrowser().auth.mfa;
      const { data, error } = await mfa.listFactors();
      if (cancelled) return;
      if (error) return setState({ kind: "error", message: "Couldn't load your verification settings. Sign in again." });

      const verified = data.totp[0];
      if (verified) return setState({ kind: "challenge", factorId: verified.id });

      // Clear half-finished enrolments (e.g. a closed tab) before starting a fresh one.
      for (const f of data.all.filter((f: { status: string }) => f.status === "unverified")) await mfa.unenroll({ factorId: f.id });

      const enrolled = await mfa.enroll({ factorType: "totp", friendlyName: `Urban Nova admin ${new Date().toISOString().slice(0, 10)}` });
      if (cancelled) return;
      if (enrolled.error) return setState({ kind: "error", message: "Couldn't start set-up. Refresh to try again." });
      setState({ kind: "enroll", factorId: enrolled.data.id, qr: enrolled.data.totp.qr_code, secret: enrolled.data.totp.secret });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (state.kind !== "enroll" && state.kind !== "challenge") return;
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.mfa.challengeAndVerify({ factorId: state.factorId, code });
    if (error) {
      setBusy(false);
      setError("That code didn't match. Codes change every 30 seconds, so use the newest one.");
      return;
    }
    // Full page load: the session just moved to aal2. router.replace() + refresh()
    // raced and re-rendered the old URL with the stale session (seen in E2E).
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/admin");
  }

  if (state.kind === "loading") return <p className="label text-muted">Preparing…</p>;
  if (state.kind === "error") return <p role="alert" className="text-danger">{state.message}</p>;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-10" noValidate>
      {state.kind === "enroll" ? (
        <div className="flex flex-col gap-6">
          <p className="label text-muted">Step 1 · Scan with your authenticator app</p>
          {/* Supabase returns the QR as an SVG data URI. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={state.qr} alt="QR code for your authenticator app" width={184} height={184} className="bg-text p-3" />
          <p className="text-small text-muted">
            Can&apos;t scan? Enter this key instead:{" "}
            <code className="tabular break-all text-text">{state.secret}</code>
          </p>
          <p className="label text-muted">Step 2 · Enter the six-digit code it shows</p>
        </div>
      ) : (
        <p className="text-muted">Enter the six-digit code from your authenticator app.</p>
      )}
      <Field
        label="Code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        error={error ?? undefined}
        autoFocus
      />
      <Button variant="accent" type="submit" disabled={busy || code.length !== 6}>
        {busy ? "Checking…" : state.kind === "enroll" ? "Turn on verification" : "Verify"}
      </Button>
    </form>
  );
}
