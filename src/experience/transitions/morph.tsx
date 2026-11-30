"use client";

import { usePathname, useRouter } from "next/navigation";
import { ViewTransition, startTransition, useEffect, useSyncExternalStore } from "react";
import { NovaImage, type NovaPhoto } from "@/ui/nova-image";

/**
 * Shared-element hand-off for things that aren't DOM images (the WebGL ribbon):
 * put a real photo exactly over the plane, give it the residence's
 * view-transition name, then navigate. The browser morphs it into the hero,
 * which carries the same name. DOM cards don't need this: they wrap their
 * photo in <ViewTransition name="residence-…"> and use a normal <Link>.
 */
type Morph = { unitId: string; fromPath: string; photo: NovaPhoto & { dominantColor?: string | null }; rect: { x: number; y: number; w: number; h: number } } | null;

let current: Morph = null;
const listeners = new Set<() => void>();
const store = {
  get: () => current,
  set(m: Morph) {
    current = m;
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

/** Navigate to a residence, morphing from `from` (an element whose box the photo should start in). */
export function useMorphTo() {
  const router = useRouter();
  return (href: string, unitId: string, photo: NonNullable<Morph>["photo"] | null, from: Element | DOMRect | null) => {
    const r = from instanceof Element ? from.getBoundingClientRect() : from;
    if (!photo || !r || !r.width) {
      startTransition(() => router.push(href));
      return;
    }
    store.set({ unitId, fromPath: location.pathname, photo, rect: { x: r.left, y: r.top, w: r.width, h: r.height } });
    // Let the overlay paint first, so the "before" snapshot contains it.
    requestAnimationFrame(() => requestAnimationFrame(() => startTransition(() => router.push(href))));
  };
}

/** Mounted once in the site layout. */
export function MorphOverlay() {
  const m = useSyncExternalStore(store.subscribe, store.get, () => null);
  const pathname = usePathname();
  // Clean up the store once we've moved on.
  useEffect(() => {
    if (store.get() && store.get()!.fromPath !== pathname) store.set(null);
  }, [pathname]);
  // Derived in render, not in an effect: the overlay must leave in the SAME
  // commit the new page's hero arrives, or the two never pair up and nothing morphs.
  if (!m || m.fromPath !== pathname) return null;
  return (
    <ViewTransition name={`residence-${m.unitId}`} share="residence-morph" default="none">
      <div aria-hidden className="pointer-events-none fixed z-[70] overflow-hidden" style={{ left: m.rect.x, top: m.rect.y, width: m.rect.w, height: m.rect.h, backgroundColor: m.photo.dominantColor ?? undefined }}>
        <NovaImage photo={m.photo} sizes="40vw" priority className="h-full w-full" />
      </div>
    </ViewTransition>
  );
}
