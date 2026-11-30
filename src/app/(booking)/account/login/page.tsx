import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Wordmark } from "@/ui/primitives";
import { GuestLogin } from "./guest-login";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function GuestLoginPage() {
  return (
    <main className="grid-12 min-h-dvh content-center gap-y-16 py-[var(--spacing-margin)]">
      <div className="col-span-12 md:col-span-5 md:col-start-2">
        <Link href="/" aria-label="Urban Nova Stays, home">
          <Wordmark size="sm" />
        </Link>
        <h1 className="display mt-16 text-display-md">Your stays</h1>
        <p className="prose-body mt-6 text-stone">Sign in with a one-time code. No password to remember.</p>
      </div>
      <div className="col-span-12 md:col-span-4 md:col-start-8 md:self-end">
        <Suspense>
          <GuestLogin />
        </Suspense>
      </div>
    </main>
  );
}
