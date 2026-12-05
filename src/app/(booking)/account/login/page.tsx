import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Wordmark, stagger } from "@/ui/primitives";
import { GuestLogin } from "./guest-login";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function GuestLoginPage() {
  return (
    <main className="grid-12 min-h-dvh content-center gap-y-16 py-[var(--spacing-margin)]">
      <div className="col-span-12 md:col-span-5 md:col-start-2">
        <Link href="/">
          <Wordmark size="sm" />
        </Link>
        <h1 className="display mt-16 text-display-md">
          <span className="m-rise">
            <span>Your stays</span>
          </span>
        </h1>
        <p className="m-enter prose-body mt-6 text-muted" style={stagger(2)}>
          Sign in with a one-time code. No password to remember.
        </p>
      </div>
      <div className="m-enter col-span-12 md:col-span-4 md:col-start-8 md:self-end" style={stagger(4)}>
        <Suspense>
          <GuestLogin />
        </Suspense>
      </div>
    </main>
  );
}
