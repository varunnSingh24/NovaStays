"use client";

import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import type { NovaPhoto } from "@/ui/nova-image";
import { cx } from "@/ui/primitives";

/** The fullscreen gallery's code loads the first time someone opens it. */
const Gallery = dynamic(() => import("./gallery-dialog"), { ssr: false, loading: () => null });

export type GalleryPhoto = NovaPhoto & { id: string; roomLabel: string | null; caption: string | null; dominantColor: string | null };

const Ctx = createContext<(index: number) => void>(() => {});

/** Wrap a property page: any GalleryTrigger inside opens the fullscreen gallery at its photo. */
export function GalleryProvider({ photos, children }: { photos: GalleryPhoto[]; children: ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const show = useCallback((i: number) => {
    returnTo.current = document.activeElement as HTMLElement | null;
    setOpen(i);
  }, []);
  return (
    <Ctx value={show}>
      {children}
      {open !== null ? (
        <Gallery
          photos={photos}
          start={open}
          onClose={() => {
            setOpen(null);
            returnTo.current?.focus();
          }}
        />
      ) : null}
    </Ctx>
  );
}

/** A photo on the page that opens the gallery. Keeps its layout: renders as a block-level button. */
export function GalleryTrigger({ index, label, className, children }: { index: number; /** Only when the visible content isn't text (a photo). */ label?: string; className?: string; children: ReactNode }) {
  const open = useContext(Ctx);
  return (
    <button type="button" onClick={() => open(index)} aria-label={label} data-cursor="view" className={cx("cursor-zoom-in text-left", className ?? "block w-full")}>
      {children}
    </button>
  );
}
