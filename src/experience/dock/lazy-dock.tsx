"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

/** The dock (and its calendar and layout-animation library) is not needed for first paint. */
const BookingDock = dynamic(() => import("./booking-dock").then((m) => m.BookingDock), { ssr: false, loading: () => null });

/**
 * Mount the booking dock once the browser is idle (or on the first scroll or
 * key press, whichever comes first), so its code never competes with the hero.
 */
export function LazyBookingDock({ maxGuests }: { maxGuests: number }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready) return;
    const go = () => setReady(true);
    const ric = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1200));
    const id = ric(go, { timeout: 2500 });
    window.addEventListener("scroll", go, { once: true, passive: true });
    window.addEventListener("keydown", go, { once: true });
    return () => {
      (window.cancelIdleCallback ?? window.clearTimeout)(id);
      window.removeEventListener("scroll", go);
      window.removeEventListener("keydown", go);
    };
  }, [ready]);
  return ready ? <BookingDock maxGuests={maxGuests} /> : null;
}
