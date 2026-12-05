"use client";

import type Lenis from "lenis";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { gsapIfLoaded, loadGsap } from "./gsap";
import { decideTier, downgrade as stepDown, readSignals, type Tier } from "./tier";

/**
 * Device tier and smooth scroll live outside React (they're facts about the
 * browser), exposed through useSyncExternalStore. Server snapshot is null:
 * the server never knows the device, and renders the static page.
 */
let tier: Tier | null = null;
let lenis: Lenis | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function setTier(t: Tier) {
  if (t === tier) return;
  tier = t;
  document.documentElement.dataset.tier = t;
  emit();
}

function measure() {
  if (tier === null && typeof window !== "undefined") {
    // ?tier=full|lite|static forces a tier for testing on a given device (QA aid).
    const forced = new URLSearchParams(location.search).get("tier");
    tier = forced === "full" || forced === "lite" || forced === "static" ? forced : decideTier(readSignals());
    document.documentElement.dataset.tier = tier;
    window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (e) => e.matches && setTier("static"));
  }
  return tier;
}

const useTier = () => useSyncExternalStore(subscribe, measure, () => null);
const useLenis = () => useSyncExternalStore(subscribe, () => lenis, () => null);

type Experience = {
  /** null until measured on the client: render the static page until then. */
  tier: Tier | null;
  /** Step down a tier (e.g. the frame budget was missed). Never steps up. */
  downgrade: (reason: string) => void;
  lenis: Lenis | null;
  scrollTo: (target: string | number | HTMLElement, opts?: { immediate?: boolean; offset?: number }) => void;
};

const Ctx = createContext<Experience>({ tier: null, downgrade: () => {}, lenis: null, scrollTo: () => {} });
export const useExperience = () => useContext(Ctx);

/** Routes where smooth scrolling would get in the way (forms, admin, checkout). */
const NATIVE_SCROLL = /^\/(admin|account|checkout|confirmed)(\/|$)/;

/**
 * Owns the device tier and the scroll engine for the public site.
 * Lenis is driven from GSAP's ticker so ScrollTrigger and smooth scroll share one clock.
 */
export function ExperienceProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const current = useTier();
  const smoothScroller = useLenis();

  const downgrade = useCallback((reason: string) => {
    if (!tier || tier === "static") return;
    // A tier forced with ?tier= stays put (QA): log instead of stepping down.
    if (new URLSearchParams(location.search).has("tier")) return void console.info(`[experience] would step down: ${reason}`);
    const next = stepDown(tier);
    if (process.env.NODE_ENV !== "production") console.info(`[experience] ${tier} → ${next}: ${reason}`);
    setTier(next);
  }, []);

  // Lenis only smooths wheel scrolling (touch stays native: syncTouch is off), so a
  // phone or tablet would download it and run its frame loop for nothing.
  const smooth = current !== null && current !== "static" && !NATIVE_SCROLL.test(pathname) && hasWheel();

  useEffect(() => {
    if (!smooth) return;
    // Lenis and GSAP load after first paint; until then the page scrolls natively.
    let dead = false;
    let cleanup: (() => void) | null = null;
    void Promise.all([loadGsap(), import("lenis")]).then(([{ gsap, ScrollTrigger }, { default: LenisCtor }]) => {
      if (dead) return;
      const l = new LenisCtor({ lerp: 0.085, wheelMultiplier: 0.9, smoothWheel: true, syncTouch: false });
      l.on("scroll", ScrollTrigger.update);
      const raf = (time: number) => l.raf(time * 1000);
      gsap.ticker.add(raf);
      gsap.ticker.lagSmoothing(0);
      lenis = l;
      emit();
      cleanup = () => {
        gsap.ticker.remove(raf);
        l.destroy();
        lenis = null;
        emit();
      };
    });
    return () => {
      dead = true;
      cleanup?.();
    };
  }, [smooth]);

  // New page: start at the top, then let triggers measure the new layout.
  useEffect(() => {
    smoothScroller?.scrollTo(0, { immediate: true });
    const id = requestAnimationFrame(() => gsapIfLoaded()?.ScrollTrigger.refresh());
    return () => cancelAnimationFrame(id);
  }, [pathname, smoothScroller]);

  const scrollTo = useCallback<Experience["scrollTo"]>(
    (target, opts) => {
      if (smoothScroller) smoothScroller.scrollTo(target, { offset: opts?.offset ?? 0, immediate: opts?.immediate, duration: 1.4 });
      else if (typeof target === "number") window.scrollTo({ top: target });
      else (typeof target === "string" ? document.querySelector(target) : target)?.scrollIntoView({ behavior: opts?.immediate ? "auto" : "smooth" });
    },
    [smoothScroller],
  );

  const value = useMemo(() => ({ tier: current, downgrade, lenis: smoothScroller, scrollTo }), [current, downgrade, smoothScroller, scrollTo]);
  return <Ctx value={value}>{children}</Ctx>;
}

/** A mouse or trackpad: the only input Lenis changes. */
function hasWheel() {
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

/** True once we know the device and it allows motion. */
export function useMotionAllowed() {
  const { tier: t } = useExperience();
  return t === "full" || t === "lite";
}
