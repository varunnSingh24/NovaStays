"use client";

import type { gsap as GsapCore } from "gsap";
import type { ScrollTrigger as ST } from "gsap/ScrollTrigger";

export type GsapKit = { gsap: typeof GsapCore; ScrollTrigger: typeof ST };

let loaded: GsapKit | null = null;
let pending: Promise<GsapKit> | null = null;

/**
 * GSAP + ScrollTrigger, loaded on demand (a separate chunk) and registered once.
 * Nothing on the page needs them for first paint: the server renders every
 * chapter complete, and motion is layered on once this resolves.
 */
export function loadGsap(): Promise<GsapKit> {
  pending ??= Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(([g, s]) => {
    const gsap = g.gsap ?? g.default;
    const { ScrollTrigger } = s;
    gsap.registerPlugin(ScrollTrigger);
    gsap.defaults({ ease: "expo.out", duration: 1.2 });
    ScrollTrigger.config({ ignoreMobileResize: true });
    loaded = { gsap, ScrollTrigger };
    return loaded;
  });
  return pending;
}

/** The kit if it has already loaded, else null (never triggers a load). */
export function gsapIfLoaded(): GsapKit | null {
  return loaded;
}

/**
 * For effects: run `fn` with GSAP as soon as it's available (at once if already
 * loaded), and clean up correctly even if the effect is torn down first.
 *   useEffect(() => withGsap(({ gsap }) => { …; return cleanup; }), deps)
 */
export function withGsap(fn: (kit: GsapKit) => void | (() => void)): () => void {
  let dead = false;
  let cleanup: void | (() => void);
  const run = (kit: GsapKit) => {
    if (!dead) cleanup = fn(kit);
  };
  if (loaded) run(loaded);
  else void loadGsap().then(run);
  return () => {
    dead = true;
    cleanup?.();
  };
}

export const EASE = {
  expoOut: "expo.out",
  expoInOut: "expo.inOut",
  quiet: "power2.out",
} as const;
