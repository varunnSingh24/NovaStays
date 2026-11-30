"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useExperience } from "../core/experience";
import { useSceneCount } from "./registry";

/** three.js + R3F + scenes: a separate chunk, never part of the first load. */
const SharedCanvas = dynamic(() => import("./shared-canvas"), { ssr: false, loading: () => null });

/**
 * Loads the one shared WebGL canvas only when: the tier is "full", some chapter
 * asked for a scene, the preloader has finished, and the browser is idle (so
 * three.js never competes with the hero for bandwidth or the main thread).
 */
export function WebGLHost() {
  const { tier } = useExperience();
  const scenes = useSceneCount();
  const [idle, setIdle] = useState(false);
  const wanted = tier === "full" && scenes > 0;

  useEffect(() => {
    if (!wanted || idle) return;
    let handle = 0;
    let cancelled = false;
    const go = () => {
      if (document.documentElement.dataset.preloading) return void (handle = window.setTimeout(go, 400));
      const ric = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1));
      ric(() => !cancelled && setIdle(true), { timeout: 1500 });
    };
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
      window.removeEventListener("load", go);
    };
  }, [wanted, idle]);

  return wanted && idle ? <SharedCanvas /> : null;
}
