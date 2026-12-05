"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const left = (until: string) => Math.max(0, Math.floor((new Date(until).getTime() - Date.now()) / 1000));

/**
 * The hold's remaining time. Visible every second; screen readers hear it once
 * a minute (and in the last minute) rather than every tick. At zero the page
 * reloads its data and shows the expired state.
 */
export function Countdown({ until }: { until: string }) {
  const router = useRouter();
  const [secs, setSecs] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      const s = left(until);
      setSecs(s);
      if (s === 0) {
        clearInterval(id);
        router.refresh();
      }
    };
    const id = setInterval(tick, 1000);
    tick();
    return () => clearInterval(id);
  }, [until, router]);

  if (secs === null) return <p className="label tabular text-muted">Held for 15 minutes</p>;
  const mm = String(Math.floor(secs / 60)).padStart(2, "0");
  const ss = String(secs % 60).padStart(2, "0");
  const minutes = Math.ceil(secs / 60);
  return (
    <p className="flex items-baseline justify-between gap-4">
      <span className="label text-muted">Dates held for</span>
      <span aria-hidden className={`display text-3xl tabular ${secs < 120 ? "text-accent" : "text-text"}`}>
        {mm}
        <span className="m-tick">:</span>
        {ss}
      </span>
      <span className="sr-only" aria-live="polite">
        {secs > 60 ? `${minutes} minutes left` : secs > 0 ? "Less than a minute left" : "The hold has expired"}
      </span>
    </p>
  );
}
