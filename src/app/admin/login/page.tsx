import type { Metadata } from "next";
import { Suspense } from "react";
import { Wordmark } from "@/ui/primitives";
import { AdminLoginForm } from "./login-form";

export const metadata: Metadata = { title: "Admin sign-in", robots: { index: false } };

export default function AdminLoginPage() {
  return (
    <main className="grid-12 min-h-dvh content-center gap-y-16 py-[var(--spacing-margin)]">
      <div className="col-span-12 md:col-span-5 md:col-start-2">
        <Wordmark size="sm" />
        <h1 className="display mt-16 text-display-md">Admin</h1>
      </div>
      <div className="col-span-12 md:col-span-4 md:col-start-8 md:self-end">
        <Suspense>
          <AdminLoginForm />
        </Suspense>
      </div>
    </main>
  );
}
