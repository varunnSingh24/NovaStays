"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const Cursor = dynamic(() => import("./cursor").then((m) => m.Cursor), { ssr: false, loading: () => null });

/** The custom cursor's code is only downloaded on devices with a mouse or trackpad; phones never fetch it. */
export function LazyCursor() {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(pointer: fine)");
    const set = () => mq.matches && setFine(true);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);
  return fine ? <Cursor /> : null;
}
