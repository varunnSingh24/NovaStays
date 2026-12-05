"use client";

import { useEffect, useRef } from "react";
import type { HomePhoto } from "@/features/homepage/data";
import { photoSrc } from "@/features/photos/keys";
import { loadGsap, withGsap } from "../core/gsap";

// The intro runs on GSAP. On a first visit, start fetching it the moment this
// module runs rather than after the page has hydrated: on a slow phone that
// wait is most of the time the intro is on screen.
if (typeof document !== "undefined" && document.documentElement.dataset.preloading) void loadGsap();

const COLS = 4;
const ROWS = 2;

/**
 * 00 — Preloader (first visit per session; never for reduced motion).
 * The boot script sets <html data-preloading> before first paint; without it
 * this overlay is display:none, so repeat visits and the static tier never see it.
 *
 * The wordmark draws as a stroke; fragments of property photos fly in, tile into
 * the doorway, and cross-fade into slices of the real hero underneath. The
 * counter follows real loading (fonts, hero, fragments). Floor 1.0s, ceiling
 * 2.5s (1.2s on phones), both counted from the start of the page load. A CSS failsafe removes it even if JavaScript fails.
 */
export function Preloader({ hero, fragments }: { hero: HomePhoto | null; fragments: HomePhoto[] }) {
  const root = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const html = document.documentElement;
    const el = root.current;
    if (!el || !html.dataset.preloading) return;
    return withGsap(({ gsap }) => {
    const phone = window.innerWidth < 768;
    const ceiling = phone ? 1200 : 2500;
    const floor = phone ? 600 : 1000;
    // Timed from when the page started loading (performance.now() counts from
    // navigation), not from when this code arrived: on a slow phone GSAP can land
    // late, and the intro must not add its full length on top of that wait.
    const left = (ms: number) => Math.max(0, ms - performance.now());
    const unlock = () => (document.body.style.overflow = "");
    document.body.style.overflow = "hidden";

    // The doorway rectangle the Arrival chapter shows on load (same maths as its CSS).
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = Math.max(16, Math.min(64, vw * 0.04));
    const half = phone ? Math.min(vw * 0.19, 240) : Math.min(vw * 0.14, 208);
    const doorX = phone ? Math.max(margin, vw / 2 - half) : vw / 2 - half;
    const door = { x: doorX, y: vh * 0.13, w: vw - doorX * 2, h: vh * 0.87 };

    // Where each hero slice sits: the hero covers the viewport (object-fit: cover + focal point).
    const tiles = gsap.utils.toArray<HTMLElement>("[data-tile]", el);
    if (hero?.width && hero.height) {
      const s = Math.max(vw / hero.width, vh / hero.height);
      const iw = hero.width * s;
      const ih = hero.height * s;
      const ix = (vw - iw) * hero.focalX;
      const iy = (vh - ih) * hero.focalY;
      tiles.forEach((t, i) => {
        const c = i % COLS;
        const r = Math.floor(i / COLS);
        const tw = door.w / COLS;
        const th = door.h / ROWS;
        const left = door.x + c * tw;
        const top = door.y + r * th;
        Object.assign(t.style, { left: `${left}px`, top: `${top}px`, width: `${tw + 0.5}px`, height: `${th + 0.5}px` });
        const slice = t.querySelector<HTMLElement>("[data-slice]")!;
        Object.assign(slice.style, { backgroundSize: `${iw}px ${ih}px`, backgroundPosition: `${ix - left}px ${iy - top}px` });
      });
    }

    // Real progress: fonts, the hero, and each fragment. The hero goes first:
    // fragments are only requested once it has decoded, so they never compete
    // with it for a phone's bandwidth. The door slices reuse the exact file the
    // hero <img> chose (no second download of the hero).
    const heroImg = document.querySelector<HTMLImageElement>("#arrival img");
    const heroReady = heroImg ? heroImg.decode().catch(() => undefined) : Promise.resolve();
    const waits: Promise<unknown>[] = [document.fonts.ready, heroReady];
    const slices = gsap.utils.toArray<HTMLElement>("[data-slice]", el);
    for (const t of tiles) {
      const url = t.dataset.src;
      if (!url) continue;
      waits.push(
        heroReady.then(
          () =>
            new Promise((res) => {
              t.style.backgroundImage = `url(${url})`;
              Object.assign(new Image(), { onload: res, onerror: res, src: url });
            }),
        ),
      );
    }
    heroReady.then(() => {
      const src = heroImg?.currentSrc || el.dataset.hero;
      if (src) slices.forEach((s) => (s.style.backgroundImage = `url(${src})`));
    });
    let done = 0;
    const progress = { shown: 0 };
    waits.forEach((w) => w.then(() => done++));
    const tick = () => {
      const elapsed = performance.now();
      const real = done / waits.length;
      const target = Math.min(1, Math.max(real * Math.min(1, elapsed / floor), elapsed / ceiling));
      progress.shown += (target - progress.shown) * 0.12;
      if (count.current) count.current.textContent = String(Math.round(progress.shown * 100)).padStart(3, "0");
    };
    gsap.ticker.add(tick);

    const tl = gsap.timeline({ paused: false });
    tl.fromTo("[data-stroke]", { strokeDashoffset: 1, fillOpacity: 0 }, { strokeDashoffset: 0, duration: Math.min(1.3, ceiling / 1600), ease: "power2.inOut" }, 0)
      .to("[data-stroke]", { fillOpacity: 1, duration: 0.4 }, ">-0.2");
    tiles.forEach((t, i) => {
      const angle = (i / tiles.length) * Math.PI * 2;
      tl.fromTo(t, { x: Math.cos(angle) * vw * 0.45, y: Math.sin(angle) * vh * 0.45, rotate: (i % 2 ? 1 : -1) * 14, scale: 0.6, autoAlpha: 0 },
        { x: 0, y: 0, rotate: 0, scale: 1, autoAlpha: 1, duration: phone ? 0.7 : 1.1, ease: "expo.out" }, 0.15 + i * 0.06);
    });

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      gsap.ticker.remove(tick);
      if (count.current) count.current.textContent = "100";
      // Already past the ceiling (a slow connection): get out of the way twice as fast.
      const late = performance.now() > ceiling;
      gsap.timeline({
        onComplete: () => {
          delete html.dataset.preloading;
          unlock();
          try {
            sessionStorage.setItem("uns:preloaded", "1");
          } catch {}
          el.style.display = "none";
        },
      })
        .to("[data-slice]", { autoAlpha: 1, duration: 0.45, stagger: 0.04, ease: "power2.out" })
        .to("[data-chrome]", { autoAlpha: 0, duration: 0.3 }, "<")
        .to("[data-veil]", { autoAlpha: 0, duration: 0.5 }, ">-0.1")
        .to(tiles, { autoAlpha: 0, duration: 0.4 }, ">-0.05")
        .timeScale(late ? 2 : 1);
    };
    Promise.all(waits).then(() => gsap.delayedCall(left(floor) / 1000, finish));
    // Never cut it shorter than a beat, so the wordmark doesn't just flash.
    gsap.delayedCall(Math.max(250, left(ceiling)) / 1000, finish);
    return () => {
      gsap.ticker.remove(tick);
      tl.kill();
      unlock();
    };
    });
  }, [hero]);

  const heroUrl = hero ? photoSrc(hero, 1600) : null;
  const sources = fragments.length ? fragments : hero ? [hero] : [];

  return (
    <div ref={root} aria-hidden data-hero={heroUrl ?? undefined} className="preloader fixed inset-0 z-[80] hidden">
      <div data-veil className="absolute inset-0 bg-base" />
      {Array.from({ length: sources.length ? COLS * ROWS : 0 }, (_, i) => {
        const src = photoSrc(sources[i % sources.length], 480);
        return (
          <div key={i} data-tile data-src={src} className="invisible absolute overflow-hidden" style={{ backgroundSize: "cover", backgroundPosition: "center" }}>
            {heroUrl ? <div data-slice className="invisible absolute inset-0 opacity-0" /> : null}
          </div>
        );
      })}
      <div data-chrome className="absolute inset-0 flex flex-col justify-between p-[var(--spacing-margin)]">
        <svg viewBox="0 0 600 120" className="w-[min(70vw,30rem)]" aria-hidden>
          <text data-stroke x="0" y="92" pathLength={1} fontFamily="var(--uns-font-display)" fontSize="104" letterSpacing="-2" fill="var(--uns-text)" fillOpacity="0" stroke="var(--uns-text)" strokeWidth="0.9" strokeDasharray="1" strokeDashoffset="1">
            Urban Nova
          </text>
        </svg>
        <span ref={count} className="label tabular text-text/80">000</span>
      </div>
    </div>
  );
}
