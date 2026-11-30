"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Homepage } from "@/features/homepage/data";
import { photoSrc } from "@/features/photos/keys";
import { UNIT_TYPE_LABEL } from "@/features/units/labels";
import { formatINR } from "@/lib/money";
import { NovaImage } from "@/ui/nova-image";
import { SectionLabel, cx } from "@/ui/primitives";
import { useWebGLScene } from "../canvas/registry";
import { useExperience } from "../core/experience";
import { sectionTint, useChapterMotion } from "../core/use-motion";
import { TransitionLink, navigateWithCurtain } from "../transitions/curtain";

type Unit = Homepage["collection"]["units"][number];
type Mode = "ribbon" | "track" | "flow" | "list";

const facts = (u: Unit) => [UNIT_TYPE_LABEL[u.type], `${u.maxGuests} guest${u.maxGuests > 1 ? "s" : ""}`, u.view].filter(Boolean).join(" · ");

/**
 * 03 — The Collection.
 *   ribbon  (full, wide)  photo planes on a 3D ribbon: scroll turns it, drag spins it,
 *                         the focused residence sharpens and lifts (canvas/scenes/ribbon)
 *   track   (lite, wide)  pinned horizontal track with parallax
 *   flow    (phones)      swipeable coverflow
 *   list    (static)      an editorial list
 * Every mode keeps a real list of links for keyboards and screen readers.
 */
export function Collection({ index, title, intro, units }: { index: number; title: string; intro: string | null; units: Unit[] }) {
  const root = useRef<HTMLElement>(null);
  const track = useRef<HTMLOListElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { tier } = useExperience();
  const [wide, setWide] = useState(false);
  const [focus, setFocus] = useState(0);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const set = () => setWide(mq.matches);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);

  const mode: Mode = tier === "full" && wide && units.length > 1 ? "ribbon" : tier === "full" || tier === "lite" ? (wide ? "track" : "flow") : "list";

  // ── ribbon ─────────────────────────────────────────────────────────────────
  const state = useRef({ progress: 0, drag: 0, focus: 0, hovering: -1, dragged: false });
  const scene = useMemo(
    () => ({
      units: units.map((u) => ({
        id: u.id,
        url: u.cover ? photoSrc(u.cover, 960) : null,
        ratio: u.cover?.width && u.cover.height ? u.cover.width / u.cover.height : 0.75,
        focal: [u.cover?.focalX ?? 0.5, u.cover?.focalY ?? 0.5],
      })),
      state,
      onOpen: (i: number) => {
        if (state.current.dragged) return;
        const u = units[i];
        if (u) navigateWithCurtain(`/residences/${u.slug}`, u.name);
      },
    }),
    [units],
  );
  const webgl = useWebGLScene("ribbon", stage, scene, mode === "ribbon");

  // The DOM panel follows whichever residence the ribbon has in focus.
  useEffect(() => {
    if (mode !== "ribbon") return;
    let raf = 0;
    const loop = () => {
      const last = units.length - 1;
      const s = state.current;
      const f = webgl ? s.focus : Math.max(0, Math.min(last, Math.round(s.progress * last + s.drag)));
      setFocus((cur) => (cur === f ? cur : f));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode, webgl, units.length]);

  // Drag to spin, with a snap to the nearest residence on release.
  useEffect(() => {
    const el = stage.current;
    if (mode !== "ribbon" || !el) return;
    const s = state.current;
    const last = units.length - 1;
    let start: { x: number; drag: number } | null = null;
    const down = (e: PointerEvent) => {
      start = { x: e.clientX, drag: s.drag };
      s.dragged = false;
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      if (Math.abs(dx) > 6) s.dragged = true;
      const total = Math.max(-0.4, Math.min(last + 0.4, s.progress * last + start.drag - dx / (el.clientWidth * 0.22)));
      s.drag = total - s.progress * last;
    };
    const up = () => {
      if (!start) return;
      start = null;
      const total = Math.max(0, Math.min(last, Math.round(s.progress * last + s.drag)));
      s.drag = total - s.progress * last;
      window.setTimeout(() => (s.dragged = false), 50);
    };
    const key = (e: KeyboardEvent) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const total = Math.max(0, Math.min(last, Math.round(s.progress * last + s.drag) + d));
      s.drag = total - s.progress * last;
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("keydown", key);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("keydown", key);
    };
  }, [mode, units.length]);

  useChapterMotion(
    root,
    ({ gsap, ScrollTrigger, el }) => {
      sectionTint(ScrollTrigger, el, units[0]?.cover?.dominantColor);
      if (mode === "ribbon") {
        ScrollTrigger.create({
          trigger: "[data-pin]",
          start: "top top",
          end: () => `+=${window.innerHeight * 0.55 * (units.length - 1)}`,
          pin: true,
          scrub: true,
          onUpdate: (self) => (state.current.progress = self.progress),
        });
        gsap.from("[data-ribbon-panel] > *", { autoAlpha: 0, y: 24, stagger: 0.08, duration: 1.2, scrollTrigger: { trigger: "[data-pin]", start: "top 70%" } });
        return;
      }
      if (mode !== "track") return;
      const cards = gsap.utils.toArray<HTMLElement>("[data-card]");
      const distance = () => Math.max(0, track.current!.scrollWidth - window.innerWidth + window.innerWidth * 0.08);
      const tween = gsap.to(track.current, {
        x: () => -distance(),
        ease: "none",
        scrollTrigger: { trigger: "[data-pin]", start: "top top", end: () => `+=${distance()}`, pin: true, scrub: 0.6, invalidateOnRefresh: true, anticipatePin: 1 },
      });
      cards.forEach((card) => {
        gsap.fromTo(card.querySelector("img"), { xPercent: -6, scale: 1.12 }, {
          xPercent: 6, ease: "none",
          scrollTrigger: { trigger: card, containerAnimation: tween, start: "left right", end: "right left", scrub: true },
        });
      });
      gsap.from(cards, { autoAlpha: 0, y: 60, duration: 1.4, stagger: 0.08, scrollTrigger: { trigger: "[data-pin]", start: "top 70%" } });
    },
    [mode],
  );

  // Phones: coverflow driven by each card's distance from the centre of the scroller.
  useEffect(() => {
    const t = track.current;
    if (!t || mode !== "flow") return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const mid = t.scrollLeft + t.clientWidth / 2;
      for (const card of t.querySelectorAll<HTMLElement>("[data-card]")) {
        const c = card.offsetLeft + card.offsetWidth / 2;
        const d = Math.max(-1, Math.min(1, (c - mid) / t.clientWidth));
        card.style.transform = `perspective(900px) rotateY(${d * -18}deg) scale(${1 - Math.abs(d) * 0.08})`;
        // Dim the photo only: the name and price keep full contrast.
        const media = card.querySelector<HTMLElement>("[data-card-media]");
        if (media) media.style.opacity = String(1 - Math.abs(d) * 0.35);
      }
    };
    const onScroll = () => (raf ||= requestAnimationFrame(update));
    update();
    t.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      t.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
      for (const card of t.querySelectorAll<HTMLElement>("[data-card]")) {
        card.style.cssText = "";
        card.querySelector<HTMLElement>("[data-card-media]")?.style.removeProperty("opacity");
      }
    };
  }, [mode]);

  const header = (
    <header className="grid-12 gap-y-6">
      <SectionLabel index={index} className="col-span-12">
        The Collection
      </SectionLabel>
      <h2 id="collection-title" className="display col-span-12 text-display-xl md:col-span-7">
        {title}
      </h2>
      {intro ? <p className="prose-body col-span-12 self-end text-stone md:col-span-4 md:col-start-9">{intro}</p> : null}
    </header>
  );

  // Ribbon only: the residences as plain links for keyboards and screen readers.
  // Invisible until focused; then it shows as a panel, so focus is never lost.
  const links = (
    <ol aria-label="Residences" className="sr-only focus-within:not-sr-only focus-within:fixed focus-within:bottom-24 focus-within:left-[var(--spacing-margin)] focus-within:z-40 focus-within:flex focus-within:flex-col focus-within:gap-2 focus-within:border focus-within:border-ink-line focus-within:bg-ink-soft focus-within:p-5">
      {units.map((u) => (
        <li key={u.id}>
          <TransitionLink href={`/residences/${u.slug}`} label={u.name}>
            {u.name}, {facts(u)}
            {u.fromNightlyPaise > 0 ? `, from ${formatINR(u.fromNightlyPaise)} a night` : ""}
          </TransitionLink>
        </li>
      ))}
    </ol>
  );

  if (mode === "ribbon") {
    const u = units[focus];
    return (
      <section ref={root} id="collection" aria-labelledby="collection-title" data-webgl={webgl ? "on" : undefined} className="relative">
        <div data-pin className="relative h-[100svh] overflow-hidden pt-28">
          {header}
          <div
            ref={stage}
            tabIndex={0}
            role="region"
            aria-label="Residences ribbon. Scroll, drag, or use the arrow keys to turn it."
            data-cursor="drag"
            className="absolute inset-0 cursor-grab touch-pan-y outline-offset-[-8px] active:cursor-grabbing"
          >
            {/* Stand-in until (or unless) WebGL draws: the focused cover, centred. */}
            <div data-dom-fallback aria-hidden className="absolute top-1/2 left-1/2 aspect-[3/4] h-[46svh] -translate-x-1/2 -translate-y-[42%] overflow-hidden" style={{ backgroundColor: u?.cover?.dominantColor ?? undefined }}>
              {u?.cover ? <NovaImage key={u.id} photo={u.cover} sizes="30vw" className="h-full w-full" /> : null}
            </div>
          </div>
          <div data-ribbon-panel className="pointer-events-none absolute inset-x-0 bottom-0 grid-12 items-end pb-[max(2rem,6svh)]">
            <p aria-hidden className="label tabular col-span-2 text-stone">
              {String(focus + 1).padStart(2, "0")} / {String(units.length).padStart(2, "0")}
            </p>
            <div className="col-span-6 flex flex-col gap-2" aria-live="polite">
              <p className="display text-display-md">{u?.name}</p>
              <p className="label tabular text-stone">
                {u ? facts(u) : null}
                {u && u.fromNightlyPaise > 0 ? ` · From ${formatINR(u.fromNightlyPaise)} / night` : ""}
              </p>
            </div>
            {u ? (
              <TransitionLink href={`/residences/${u.slug}`} label={u.name} className="label pointer-events-auto col-span-4 justify-self-end text-brass hover:text-bone" data-cursor="view">
                View residence →
              </TransitionLink>
            ) : null}
          </div>
        </div>
        {links}
      </section>
    );
  }

  const moving = mode === "track" || mode === "flow";
  return (
    <section ref={root} id="collection" aria-labelledby="collection-title" className="relative">
      <div data-pin className={cx("flex flex-col justify-center gap-12 py-[var(--spacing-section)]", mode === "track" && "h-[100svh] py-0")}>
        {header}
        <ol
          ref={track}
          aria-label="Residences"
          className={cx(
            "flex gap-[var(--spacing-gutter)] px-[var(--spacing-margin)]",
            mode === "track" ? "w-max will-change-transform" : mode === "flow" ? "snap-x snap-mandatory overflow-x-auto pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "flex-col md:grid md:grid-cols-2",
          )}
        >
          {units.map((u, i) => (
            <li
              key={u.id}
              data-card
              className={cx("group shrink-0", mode === "track" ? (i % 2 ? "mt-[12svh] w-[26vw]" : "w-[32vw]") : mode === "flow" ? "w-[78vw] snap-center" : i % 3 === 0 ? "md:col-span-2" : "")}
            >
              <TransitionLink href={`/residences/${u.slug}`} label={u.name} data-cursor="view" className="flex flex-col gap-4 outline-offset-8">
                <div
                  data-card-media
                  className={cx("relative overflow-hidden", mode === "track" ? (i % 2 ? "aspect-[4/5]" : "aspect-[3/4]") : "aspect-[4/5] md:aspect-[16/10]")}
                  style={{ backgroundColor: u.cover?.dominantColor ?? "var(--color-ink-soft)" }}
                >
                  {u.cover ? (
                    <NovaImage photo={u.cover} sizes={moving && wide ? "32vw" : "(min-width: 768px) 50vw, 80vw"} className="h-full w-full transition-transform duration-[1.4s] ease-[var(--ease-expo-out)] group-hover:scale-[1.03]" />
                  ) : null}
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <div className="flex items-baseline gap-4">
                    <span className="label tabular text-stone">{String(u.number).padStart(2, "0")}</span>
                    <h3 className="display text-3xl md:text-4xl">{u.name}</h3>
                  </div>
                  {u.fromNightlyPaise > 0 ? <p className="label tabular shrink-0 text-stone">From {formatINR(u.fromNightlyPaise)}</p> : null}
                </div>
                <p className="label tabular text-stone">{facts(u)}</p>
              </TransitionLink>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
