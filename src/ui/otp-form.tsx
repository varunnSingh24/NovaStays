"use client";

import { useState } from "react";
import { Button, Field } from "./primitives";

/**
 * Two-step "send code → enter code" form, shared by admin and guest sign-in.
 * The caller supplies the send/verify functions, so this component holds no auth logic.
 *
 * Inputs are uncontrolled and the forms use React form actions. On a slow phone,
 * someone may type and submit before React has hydrated. A controlled input would
 * wipe what they typed, and a plain onSubmit would fall back to a native GET that
 * puts the email in the URL. React queues an early action and replays it once hydrated.
 */
export function OtpForm({
  identifierLabel,
  identifierType,
  identifierHint,
  initialIdentifier = "",
  send,
  verify,
  onVerified,
  display = (v) => v,
  sentNote,
}: {
  identifierLabel: string;
  identifierType: "email" | "tel";
  identifierHint?: string;
  initialIdentifier?: string;
  send: (identifier: string) => Promise<string | null>; // returns error message or null
  verify: (identifier: string, code: string) => Promise<string | null>;
  onVerified: () => void;
  /** How to show the address the code went to (e.g. a phone number tidied up). */
  display?: (identifier: string) => string;
  /** A line under "We sent a code to …", e.g. that an email's link works too. */
  sentNote?: string;
}) {
  const [step, setStep] = useState<"identify" | "code">("identify");
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const noun = identifierType === "tel" ? "number" : "email address";

  async function onSend(form: FormData) {
    const value = String(form.get("identifier") ?? "").trim();
    setIdentifier(value); // React resets the form after an action; keep what they typed
    if (value.replace(/[\s+]/g, "").length < 5) return setError(`Enter your ${noun}.`);
    setBusy(true);
    setError(null);
    const err = await send(value);
    setBusy(false);
    if (err) return setError(err);
    setStep("code");
  }

  async function onVerify(form: FormData) {
    const code = String(form.get("code") ?? "").replace(/\D/g, "");
    if (code.length < 6) return setError("Enter the six-digit code.");
    setBusy(true);
    setError(null);
    const err = await verify(identifier, code);
    if (err) {
      setBusy(false);
      return setError(err);
    }
    onVerified();
  }

  if (step === "identify") {
    return (
      <form action={onSend} className="flex flex-col gap-10" noValidate>
        <Field
          name="identifier"
          label={identifierLabel}
          type={identifierType}
          inputMode={identifierType === "tel" ? "tel" : "email"}
          autoComplete={identifierType === "tel" ? "tel" : "email"}
          required
          defaultValue={identifier}
          hint={identifierHint}
          error={error ?? undefined}
          autoFocus
        />
        <Button variant="accent" type="submit" disabled={busy}>
          {busy ? "Sending…" : "Send code"}
        </Button>
      </form>
    );
  }

  return (
    // The code step opens in place of the first (globals.css: .m-open).
    <form action={onVerify} className="m-open flex flex-col gap-10" noValidate>
      <p className="text-muted">
        We sent a code to <span className="text-text">{display(identifier)}</span>.
        {sentNote ? <> {sentNote}</> : null}
      </p>
      <Field
        name="code"
        label="Code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={10}
        required
        error={error ?? undefined}
        className="tabular"
        autoFocus
      />
      <div className="flex flex-wrap items-center gap-8">
        <Button variant="accent" type="submit" disabled={busy}>
          {busy ? "Checking…" : "Continue"}
        </Button>
        <Button
          variant="quiet"
          type="button"
          onClick={() => {
            setStep("identify");
            setError(null);
          }}
        >
          Use a different {identifierType === "tel" ? "number" : "email"}
        </Button>
      </div>
    </form>
  );
}
