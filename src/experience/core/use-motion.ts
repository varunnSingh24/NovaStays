"use client";

import type { ScrollTrigger as ST } from "gsap/ScrollTrigger";
import { useEffect, useRef, type DependencyList, type RefObject } from "react";
import { useExperience } from "./experience";
import { gsapIfLoaded, loadGsap, type GsapKit } from "./gsap";
import type { Tier } from "./tier";
import { theme } from "@/styles/theme.generated";

type Gsap = GsapKit["gsap"];

/**
 * Run a chapter's choreography inside a gsap.context scoped to `scope`, only
 * when the tier allows motion, and revert everything (styles, triggers, pins)
 * on unmount or tier change. Static tier = the server-rendered page, untouched.
 */
export function useChapterMotion(
  scope: RefObject<HTMLElement | null>,
  setup: (ctx: { gsap: Gsap; ScrollTrigger: typeof ST; tier: Exclude<Tier, "static">; el: HTMLElement }) => void | (() => void),
  deps: DependencyList = [],
) {
  const { tier } = useExperience();
  const setupRef = useRef(setup);
  useEffect(() => {
    setupRef.current = setup;
  });

  useEffect(() => {
    const el = scope.current;
    if (!el || (tier !== "full" && tier !== "lite")) return;
    let cleanup: void | (() => void);
    let ctx: { revert: () => void } | null = null;
    // Jobs only run once GSAP has loaded (see drain), so the kit is there.
    const cancel = enqueue(() => {
      const { gsap, ScrollTrigger } = gsapIfLoaded()!;
      ctx = gsap.context(() => {
        cleanup = setupRef.current({ gsap, ScrollTrigger, tier, el });
      }, el);
    }, () => gsapIfLoaded()?.ScrollTrigger.refresh());
    return () => {
      cancel();
      cleanup?.();
      ctx?.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tier, scope, ...deps]);
}

/*
 * Chapter setups run one per task, in page order, so ten chapters of
 * choreography never become one long main-thread task (a phone would freeze
 * for half a second). Order matters: pins push later chapters down, so each
 * trigger is created after the ones above it. One ScrollTrigger.refresh() runs
 * when the queue is empty (fonts and images may have shifted layout by then).
 */
const queue: { run: () => void; done: () => void }[] = [];
let draining = false;

function enqueue(run: () => void, done: () => void) {
  const job = { run, done };
  queue.push(job);
  if (!draining) {
    // Start once GSAP has loaded (its own chunk, after first paint), on a fresh
    // task, so every chapter of this commit has enqueued by then.
    draining = true;
    void loadGsap().then(() => window.setTimeout(drain, 0));
  }
  return () => {
    const i = queue.indexOf(job);
    if (i >= 0) queue.splice(i, 1);
  };
}

function drain() {
  const job = queue.shift();
  if (!job) {
    draining = false;
    return;
  }
  job.run();
  if (queue.length) window.setTimeout(drain, 0);
  else {
    draining = false;
    window.setTimeout(job.done, 120);
  }
}

/** Ease the page background toward this section's photo colour (8–12% into ink). */
export function sectionTint(ScrollTrigger: typeof ST, el: HTMLElement, colour: string | null | undefined) {
  if (!colour) return;
  const tint = mix(theme.colours.base, colour, 0.05);
  const set = (c: string) => document.documentElement.style.setProperty("--section-tint", c);
  ScrollTrigger.create({
    trigger: el,
    start: "top 55%",
    end: "bottom 45%",
    onEnter: () => set(tint),
    onEnterBack: () => set(tint),
    onLeave: () => set("var(--uns-base)"),
    onLeaveBack: () => set("var(--uns-base)"),
  });
}

/** Blend two #rrggbb colours: t = 0 → a, 1 → b. */
export function mix(a: string, b: string, t: number) {
  const pa = a.match(/\w\w/g)!.map((h) => parseInt(h, 16));
  const pb = b.match(/\w\w/g)!.map((h) => parseInt(h, 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
