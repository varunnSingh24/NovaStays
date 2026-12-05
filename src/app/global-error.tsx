"use client";

import { useEffect } from "react";
import { reportClientError } from "@/features/monitoring/client";
import { theme } from "@/styles/theme.generated";

/** Last resort, when even the root layout failed: plain HTML, inline styles, no fonts to load. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  // An error with a digest happened on the server, which has already reported it.
  useEffect(() => {
    if (!(error instanceof Error && "digest" in error && error.digest)) reportClientError(error);
  }, [error]);
  return (
    <html lang="en-IN">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: theme.colours.base, color: theme.colours.text, fontFamily: theme.fonts.display }}>
        <main style={{ maxWidth: 520, padding: 24 }}>
          <h1 style={{ fontWeight: 400, fontSize: 40, margin: "0 0 16px" }}>Something went wrong on our side.</h1>
          <p style={{ color: theme.colours.muted, fontFamily: theme.fonts.body, lineHeight: 1.6 }}>Please try again in a moment. If you were paying, your payment is safe.</p>
          <button type="button" onClick={() => retry()} style={{ marginTop: 16, background: theme.colours.accent, color: theme.colours.baseRaised, fontFamily: theme.fonts.body, border: 0, padding: "14px 24px", letterSpacing: "0.14em", textTransform: "uppercase", fontSize: 12, cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
