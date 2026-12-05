"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Payment received, confirmation on its way (webhook): look again every few seconds, for up to two minutes. */
export function Confirming() {
  const router = useRouter();
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      if (++n > 40) {
        clearInterval(id);
        setGaveUp(true);
      } else router.refresh();
    }, 3000);
    return () => clearInterval(id);
  }, [router]);
  return (
    <p className="text-muted" role="status">
      {gaveUp
        ? "This is taking longer than usual. Your payment is safe: you'll get a confirmation by email as soon as it's through, or a full refund."
        : "We've received your payment and are confirming the booking. This page updates by itself."}
    </p>
  );
}
