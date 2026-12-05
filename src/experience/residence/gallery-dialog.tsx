"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { NovaImage } from "@/ui/nova-image";
import { cx } from "@/ui/primitives";
import { useExperience } from "../core/experience";
import type { GalleryPhoto } from "./gallery";

const pad = (n: number) => String(n).padStart(2, "0");
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * Fullscreen gallery. Swipe or drag between photos (a flick carries on to the
 * next one), pinch or double-tap to zoom and drag to pan, arrow keys, Home/End,
 * + / −, Esc. Thumbnails along the bottom; room label, caption and "07 / 24".
 * Only nearby photos load. Built on <dialog> for focus trapping and Esc.
 */
export default function Gallery({ photos, start, onClose }: { photos: GalleryPhoto[]; start: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const thumbs = useRef<HTMLOListElement>(null);
  const [index, setIndex] = useState(start);
  const [drag, setDrag] = useState(0); // px, while dragging between photos
  const [dragging, setDragging] = useState(false);
  const [touching, setTouching] = useState(false); // a finger or mouse is down: no easing on zoom/pan
  const [zoom, setZoom] = useState({ s: 1, x: 0, y: 0 });
  const { lenis } = useExperience();
  const n = photos.length;
  const p = photos[index];

  // Open as a modal; pause smooth scroll underneath.
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    lenis?.stop();
    return () => lenis?.start();
  }, [lenis]);

  const go = useCallback(
    (i: number) => {
      setIndex(clamp(i, 0, n - 1));
      setZoom({ s: 1, x: 0, y: 0 });
      setDrag(0);
    },
    [n],
  );

  // Keep the current thumbnail in view.
  useEffect(() => {
    thumbs.current?.querySelector<HTMLElement>(`[data-i="${index}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [index]);

  const zoomAt = (s: number, cx = 0, cy = 0) =>
    setZoom((z) => {
      const next = clamp(s, 1, 4);
      if (next === 1) return { s: 1, x: 0, y: 0 };
      // Keep the point under (cx, cy) (relative to the stage centre) still.
      const k = next / z.s;
      return { s: next, x: cx - (cx - z.x) * k, y: cy - (cy - z.y) * k };
    });

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") go(index + 1);
    else if (e.key === "ArrowLeft") go(index - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(n - 1);
    else if (e.key === "+" || e.key === "=") zoomAt(zoom.s * 1.5);
    else if (e.key === "-") zoomAt(zoom.s / 1.5);
    else return;
    e.preventDefault();
  }

  // ── Pointer gestures ──────────────────────────────────────────────────────
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ kind: "swipe" | "pan" | "pinch"; x: number; y: number; t: number; z: typeof zoom; dist: number; lastX: number; lastT: number; v: number } | null>(null);
  const lastTap = useRef(0);

  const centreOf = (e: { clientX: number; clientY: number }) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
  };

  function down(e: RPointerEvent) {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setTouching(true);
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      gesture.current = { kind: "pinch", x: 0, y: 0, t: 0, z: zoom, dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), lastX: 0, lastT: 0, v: 0 };
      setDragging(false);
      setDrag(0);
      return;
    }
    // Double tap / double click toggles zoom at that point.
    const now = performance.now();
    if (now - lastTap.current < 300) {
      const c = centreOf(e);
      zoomAt(zoom.s > 1 ? 1 : 2.5, c.x, c.y);
      lastTap.current = 0;
      gesture.current = null;
      return;
    }
    lastTap.current = now;
    gesture.current = { kind: zoom.s > 1 ? "pan" : "swipe", x: e.clientX, y: e.clientY, t: now, z: zoom, dist: 0, lastX: e.clientX, lastT: now, v: 0 };
  }

  function move(e: RPointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pinch") {
      const pts = [...pointers.current.values()];
      if (pts.length < 2) return;
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = centreOf({ clientX: (pts[0].x + pts[1].x) / 2, clientY: (pts[0].y + pts[1].y) / 2 });
      const s = clamp((g.z.s * dist) / g.dist, 1, 4);
      const k = s / g.z.s;
      setZoom(s === 1 ? { s: 1, x: 0, y: 0 } : { s, x: mid.x - (mid.x - g.z.x) * k, y: mid.y - (mid.y - g.z.y) * k });
    } else if (g.kind === "pan") {
      setZoom({ ...g.z, x: g.z.x + e.clientX - g.x, y: g.z.y + e.clientY - g.y });
    } else {
      const now = performance.now();
      g.v = (e.clientX - g.lastX) / Math.max(1, now - g.lastT); // px per ms, for the flick
      g.lastX = e.clientX;
      g.lastT = now;
      const dx = e.clientX - g.x;
      // Resist at the ends.
      setDrag((index === 0 && dx > 0) || (index === n - 1 && dx < 0) ? dx * 0.3 : dx);
      if (Math.abs(dx) > 4) setDragging(true);
    }
  }

  function up(e: RPointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) setTouching(false);
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pinch") {
      if (pointers.current.size === 0) gesture.current = null;
      return;
    }
    gesture.current = null;
    if (g.kind === "swipe") {
      const w = stage.current?.clientWidth ?? window.innerWidth;
      // Where the flick would carry the strip, projected ~250 ms ahead.
      const projected = drag + g.v * 250;
      const step = Math.abs(projected) > w * 0.2 ? -Math.sign(projected) : 0;
      setDragging(false);
      go(index + step);
    }
  }

  function wheel(e: React.WheelEvent) {
    if (!e.ctrlKey) return; // trackpad pinch arrives as ctrl+wheel
    e.preventDefault();
    const c = centreOf(e);
    zoomAt(zoom.s * Math.exp(-e.deltaY * 0.01), c.x, c.y);
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onKeyDown={onKey}
      aria-label="Photo gallery"
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-base p-0 text-text backdrop:bg-base"
      data-lenis-prevent
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center justify-between gap-6 px-[var(--spacing-margin)] py-4">
          <p className="label tabular" aria-hidden>
            {pad(index + 1)} / {pad(n)}
          </p>
          <p className="label truncate text-muted">{p.roomLabel ?? ""}</p>
          <button type="button" autoFocus onClick={() => dialog.current?.close()} className="label px-2 py-2 hover:text-accent">
            Close
          </button>
        </header>

        <p className="sr-only" aria-live="polite">
          Photo {index + 1} of {n}
          {p.roomLabel ? `, ${p.roomLabel}` : ""}
          {p.altText ? `: ${p.altText}` : ""}
        </p>

        <div
          ref={stage}
          className="relative min-h-0 flex-1 touch-none overflow-hidden select-none"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onWheel={wheel}
        >
          <ol
            className={cx("flex h-full", !dragging && "transition-transform duration-500 ease-[var(--ease-expo-out)] motion-reduce:transition-none")}
            style={{ transform: `translate3d(calc(${-index * 100}% + ${drag}px), 0, 0)` }}
          >
            {photos.map((ph, i) => (
              <li key={ph.id} className="relative h-full w-full shrink-0" aria-hidden={i !== index}>
                {Math.abs(i - index) <= 2 ? (
                  <div
                    className={cx("h-full w-full", i === index && !touching && "transition-transform duration-300 motion-reduce:transition-none")}
                    style={i === index ? { transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.s})` } : undefined}
                  >
                    <NovaImage photo={ph} fit="contain" sizes="100vw" priority={i === index} className="pointer-events-none h-full w-full" />
                  </div>
                ) : null}
              </li>
            ))}
          </ol>

          <button type="button" aria-label="Previous photo" disabled={index === 0} onClick={() => go(index - 1)}
            className="absolute top-1/2 left-2 hidden size-12 -translate-y-1/2 items-center justify-center text-text/70 hover:text-text disabled:opacity-0 md:flex">
            ←
          </button>
          <button type="button" aria-label="Next photo" disabled={index === n - 1} onClick={() => go(index + 1)}
            className="absolute top-1/2 right-2 hidden size-12 -translate-y-1/2 items-center justify-center text-text/70 hover:text-text disabled:opacity-0 md:flex">
            →
          </button>
        </div>

        <footer className="flex flex-col gap-3 px-[var(--spacing-margin)] pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {p.caption ? <p className="text-small text-muted">{p.caption}</p> : null}
          <ol ref={thumbs} className="flex gap-2 overflow-x-auto pb-1" aria-label="All photos">
            {photos.map((ph, i) => (
              <li key={ph.id} className="shrink-0">
                <button
                  type="button"
                  data-i={i}
                  aria-label={`Photo ${i + 1}${ph.roomLabel ? `, ${ph.roomLabel}` : ""}`}
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => go(i)}
                  className={cx("block h-14 w-20 overflow-hidden outline-offset-2 transition-opacity", i === index ? "opacity-100 outline outline-1 outline-accent" : "opacity-45 hover:opacity-80")}
                >
                  <NovaImage photo={ph} sizes="80px" className="h-full w-full" />
                </button>
              </li>
            ))}
          </ol>
        </footer>
      </div>
    </dialog>
  );
}
