"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type MouseEvent } from "react";
import { toast } from "sonner";
import type { RoomInfo } from "@/features/floorplans/svg";
import { photoSrc } from "@/features/photos/keys";
import { saveHotspots, uploadFloorPlan } from "@/features/units/settings-actions";
import { NumberInput, Select } from "@/ui/admin-kit";
import { Button } from "@/ui/primitives";

type Hotspot = { roomLabel: string; x: number; y: number; photoId: string | null };
type Plan = { id: string; markup: string; rooms: RoomInfo[]; metresPerUnit: number; wallHeightM: number; hotspots: Hotspot[] };
type Photo = { id: string; variantVersion: number; widths: number[]; roomLabel: string | null; altText: string | null };

export function FloorPlanEditor({ unitId, plan, photos }: { unitId: string; plan: Plan | null; photos: Photo[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [hotspots, setHotspots] = useState<Hotspot[]>(plan?.hotspots ?? []);
  const [scale, setScale] = useState({ metresPerUnit: plan?.metresPerUnit ?? 0.01, wallHeightM: plan?.wallHeightM ?? 3.3 });
  const box = useRef<HTMLDivElement>(null);

  function upload(file: File) {
    const form = new FormData();
    form.set("file", file);
    start(async () => {
      const res = await uploadFloorPlan(unitId, form);
      if (!res.ok) return void toast.error(res.error, { duration: 10_000 });
      toast(`Plan uploaded · ${res.rooms} rooms found`);
      setHotspots([]);
      router.refresh();
    });
  }

  /** Click on the plan → hotspot in SVG coordinates, labelled with the nearest room. */
  function place(e: MouseEvent<HTMLDivElement>) {
    const svg = box.current?.querySelector("svg");
    if (!svg || !plan) return;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    const nearest = [...plan.rooms].sort((a, b) => Math.hypot(a.centroid[0] - p.x, a.centroid[1] - p.y) - Math.hypot(b.centroid[0] - p.x, b.centroid[1] - p.y))[0];
    const roomLabel = nearest?.label ?? "Room";
    const photo = photos.find((ph) => ph.roomLabel?.toLowerCase() === roomLabel.toLowerCase());
    setHotspots((h) => [...h, { roomLabel, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, photoId: photo?.id ?? null }]);
  }

  const vb = plan ? (plan.markup.match(/viewBox="([^"]+)"/)?.[1] ?? "0 0 1000 1000").split(/[\s,]+/).map(Number) : [0, 0, 1, 1];

  return (
    <div className="grid max-w-6xl grid-cols-1 gap-12 lg:grid-cols-[1fr_22rem]">
      <section className="flex flex-col gap-6">
        <label className="flex flex-col gap-3 border border-dashed border-text/25 p-6 text-center hover:border-accent">
          <span className="display text-2xl">{plan ? "Replace the floor plan" : "Upload a floor plan"}</span>
          <span className="text-small text-muted">
            SVG with a <code>walls</code> group and room shapes in a <code>rooms</code> group, each marked{" "}
            <code>data-room=&quot;Living&quot;</code>. Send me a PDF or image of the plan if you&apos;d rather I prepare it.
          </span>
          <input type="file" accept=".svg,image/svg+xml" className="sr-only" disabled={pending} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <span className="label text-accent">{pending ? "Checking…" : "Choose SVG"}</span>
        </label>

        {plan ? (
          <>
            <p className="text-small text-muted">Click on the plan to add a hotspot. It links to that room&apos;s photos on the site.</p>
            <div
              ref={box}
              onClick={place}
              role="application"
              aria-label="Floor plan. Click to add a hotspot."
              className="relative cursor-crosshair bg-text p-4 text-base [&_svg]:h-auto [&_svg]:w-full [&_#walls_*]:fill-base [&_#rooms_*]:fill-transparent [&_#rooms_*]:stroke-base/20"
            >
              <div dangerouslySetInnerHTML={{ __html: plan.markup }} />
              <svg viewBox={vb.join(" ")} className="pointer-events-none absolute inset-4" style={{ width: "calc(100% - 2rem)", height: "calc(100% - 2rem)" }}>
                {plan.rooms.map((r) => (
                  <text key={r.label} x={r.centroid[0]} y={r.centroid[1]} textAnchor="middle" fontSize={vb[2] / 40} fill="var(--uns-accent-deep)">
                    {r.label}
                  </text>
                ))}
                {hotspots.map((h, i) => (
                  <circle key={i} cx={h.x} cy={h.y} r={vb[2] / 90} fill="var(--uns-accent)" stroke="var(--uns-base-raised)" strokeWidth={vb[2] / 400} />
                ))}
              </svg>
            </div>
          </>
        ) : null}
      </section>

      {plan ? (
        <aside className="flex flex-col gap-8">
          <div className="grid grid-cols-2 gap-6">
            <NumberInput label="Metres per SVG unit" step={0.001} value={scale.metresPerUnit} hint="0.01 if drawn in centimetres."
              onValue={(n) => setScale((s) => ({ ...s, metresPerUnit: n ?? 0.01 }))} />
            <NumberInput label="Ceiling height (m)" step={0.1} value={scale.wallHeightM} onValue={(n) => setScale((s) => ({ ...s, wallHeightM: n ?? 3.3 }))} />
          </div>
          <div className="flex flex-col gap-4">
            <p className="label text-muted">Hotspots · {hotspots.length}</p>
            {hotspots.map((h, i) => (
              <div key={i} className="flex flex-col gap-3 border-b border-base-line pb-4">
                <Select label="Room" id={`hs-r-${i}`} value={h.roomLabel} options={plan.rooms.map((r) => ({ value: r.label, label: r.label }))}
                  onChange={(e) => setHotspots((x) => x.map((y, j) => (j === i ? { ...y, roomLabel: e.target.value } : y)))} />
                <Select label="Opens photo" id={`hs-p-${i}`} value={h.photoId ?? ""}
                  options={[{ value: "", label: "All photos of the room" }, ...photos.map((p) => ({ value: p.id, label: p.roomLabel ? `${p.roomLabel} · ${p.altText ?? p.id.slice(-5)}` : (p.altText ?? p.id.slice(-5)) }))]}
                  onChange={(e) => setHotspots((x) => x.map((y, j) => (j === i ? { ...y, photoId: e.target.value || null } : y)))} />
                {h.photoId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoSrc(photos.find((p) => p.id === h.photoId)!, 480)} alt="" className="aspect-video w-full object-cover" />
                ) : null}
                <Button type="button" variant="quiet" className="self-start" onClick={() => setHotspots((x) => x.filter((_, j) => j !== i))}>
                  Remove
                </Button>
              </div>
            ))}
          </div>
          <Button
            variant="accent"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await saveHotspots(plan.id, hotspots, scale);
                if (!res.ok) return void toast.error(res.error);
                toast("Floor plan saved");
                router.refresh();
              })
            }
          >
            Save hotspots
          </Button>
        </aside>
      ) : null}
    </div>
  );
}
