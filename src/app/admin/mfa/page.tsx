import type { Metadata } from "next";
import { Wordmark } from "@/ui/primitives";
import { MfaFlow } from "./mfa-flow";

export const metadata: Metadata = { title: "Two-step verification", robots: { index: false } };

export default function MfaPage() {
  return (
    <main className="grid-12 min-h-dvh content-center gap-y-16 py-[var(--spacing-margin)]">
      <div className="col-span-12 md:col-span-5 md:col-start-2">
        <Wordmark size="sm" />
        <h1 className="display mt-16 text-display-md">Two-step verification</h1>
        <p className="prose-body mt-6 text-muted">
          The owner account uses an authenticator app (Google Authenticator, 1Password, Authy) as a second step. It
          protects guest IDs, payments and refunds.
        </p>
      </div>
      <div className="col-span-12 md:col-span-4 md:col-start-8 md:self-end">
        <MfaFlow />
      </div>
    </main>
  );
}
