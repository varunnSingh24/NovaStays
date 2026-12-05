"use client";

import { photoSrc, type PhotoForUrl } from "@/features/photos/keys";

const CROPS = [
  { label: "Hero · desktop", ratio: "16 / 9" },
  { label: "Card", ratio: "3 / 4" },
  { label: "Phone", ratio: "9 / 16" },
];

/**
 * Click (or use arrow keys) to set what must stay in frame. The three previews
 * show how the photo crops in the places it's used.
 */
export function FocalPicker({
  photo,
  focal,
  onChange,
}: {
  photo: PhotoForUrl & { width: number | null; height: number | null };
  focal: { x: number; y: number };
  onChange: (f: { x: number; y: number }) => void;
}) {
  const src = photoSrc(photo, 960);
  const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));
  const pos = `${focal.x * 100}% ${focal.y * 100}%`;

  return (
    <div className="flex flex-col gap-4">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Focal point. Click the part of the photo that must stay in frame, or use the arrow keys."
        aria-valuetext={`${Math.round(focal.x * 100)}% across, ${Math.round(focal.y * 100)}% down`}
        aria-valuenow={Math.round(focal.x * 100)}
        className="relative cursor-crosshair select-none"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          onChange({ x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) });
        }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.1 : 0.02;
          const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
          if (!d) return;
          e.preventDefault();
          onChange({ x: clamp(focal.x + d[0]), y: clamp(focal.y + d[1]) });
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="block max-h-[52vh] w-full object-contain" draggable={false} />
        <span
          aria-hidden
          className="pointer-events-none absolute size-9 -translate-x-1/2 -translate-y-1/2 rounded-full border border-text shadow-[0_0_0_1px_color-mix(in_oklab,var(--uns-text)_70%,transparent)]"
          style={{ left: `${focal.x * 100}%`, top: `${focal.y * 100}%` }}
        >
          <span className="absolute top-1/2 left-1/2 size-1.5 -translate-1/2 rounded-full bg-accent" />
        </span>
      </div>
      <div className="grid grid-cols-[2.4fr_1fr_0.75fr] items-end gap-3">
        {CROPS.map((c) => (
          <figure key={c.label} className="flex flex-col gap-1.5">
            <div className="w-full overflow-hidden bg-base" style={{ aspectRatio: c.ratio }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="h-full w-full object-cover" style={{ objectPosition: pos }} />
            </div>
            <figcaption className="label text-[0.6rem] text-muted">{c.label}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
