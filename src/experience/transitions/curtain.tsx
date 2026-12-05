"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore, type ComponentProps, type MouseEvent } from "react";
import { withGsap } from "../core/gsap";
import { useExperience } from "../core/experience";

/** Tiny store: what the curtain is doing and which name it shows. */
type State = { phase: "idle" | "covering" | "covered" | "revealing"; label: string; href: string };
let state: State = { phase: "idle", label: "", href: "" };
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
const useCurtain = () => useSyncExternalStore(subscribe, () => state, () => state);

/** Navigate behind the curtain from code (e.g. a WebGL click). Returns false if a transition is already running. */
export function navigateWithCurtain(href: string, label: string) {
  if (state.phase !== "idle") return false;
  set({ phase: "covering", label, href });
  return true;
}

/**
 * Link that navigates behind an ink curtain carrying the destination's name.
 * Falls back to a normal link for modified clicks, other origins, the current
 * page, and the static tier.
 */
export function TransitionLink({ label, href, onClick, ...rest }: ComponentProps<typeof Link> & { label?: string }) {
  const { tier } = useExperience();
  const pathname = usePathname();
  const to = typeof href === "string" ? href : (href.pathname ?? "/");
  return (
    <Link
      href={href}
      {...rest}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (tier !== "full" && tier !== "lite") return;
        if (to.split("#")[0] === pathname || to.startsWith("http") || rest.target === "_blank") return;
        e.preventDefault();
        if (state.phase !== "idle") return;
        set({ phase: "covering", label: label ?? "", href: to });
      }}
    />
  );
}

export function Curtain() {
  const { phase, label, href } = useCurtain();
  const router = useRouter();
  const pathname = usePathname();
  const panel = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLParagraphElement>(null);
  const from = useRef(pathname);

  // Cover, then navigate.
  useEffect(() => {
    if (phase !== "covering" || !panel.current) return;
    return withGsap(({ gsap }) => {
    from.current = pathname;
    router.prefetch(href);
    const tl = gsap.timeline({
      onComplete: () => {
        set({ phase: "covered" });
        router.push(href, { scroll: false });
      },
    });
    tl.set(panel.current, { yPercent: 100, autoAlpha: 1 })
      .to(panel.current, { yPercent: 0, duration: 0.6, ease: "expo.inOut" })
      .fromTo(word.current, { yPercent: 110 }, { yPercent: 0, duration: 0.6, ease: "expo.out" }, "-=0.25");
    return () => void tl.kill();
    });
  }, [phase, href, router, pathname]);

  // The new page is in: wait for its first image, then lift.
  useEffect(() => {
    if (phase !== "covered" || pathname === from.current || !panel.current) return;
    let cancelled = false;
    return withGsap(({ gsap }) => {
    const img = document.querySelector<HTMLImageElement>("main img");
    const ready = img && !img.complete ? Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 900))]) : Promise.resolve();
    ready.then(() => {
      if (cancelled) return;
      set({ phase: "revealing" });
      gsap
        .timeline({ onComplete: () => set({ phase: "idle", label: "" }) })
        .to(word.current, { yPercent: -110, duration: 0.45, ease: "expo.in" })
        .to(panel.current, { yPercent: -100, duration: 0.7, ease: "expo.inOut" }, "-=0.15")
        .set(panel.current, { autoAlpha: 0 });
    });
    return () => {
      cancelled = true;
    };
    });
  }, [phase, pathname]);

  return (
    <div
      ref={panel}
      aria-hidden={phase === "idle"}
      className="pointer-events-none invisible fixed inset-0 z-[65] flex items-end bg-base px-[var(--spacing-margin)] pb-[var(--spacing-margin)] opacity-0"
      style={{ pointerEvents: phase === "idle" ? "none" : "auto" }}
    >
      <div className="overflow-hidden">
        <p ref={word} role="status" className="display text-display-xl text-text">
          {label}
        </p>
      </div>
    </div>
  );
}
