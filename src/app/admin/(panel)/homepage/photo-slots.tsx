"use client";

import { useMemo, useState } from "react";
import type { PickPhoto } from "@/features/homepage/editor-data";
import { Dialog } from "@/ui/admin-kit";
import { Button, cx } from "@/ui/primitives";

type SlotDef = { slot: string; label: string; many?: boolean; max?: number };

/**
 * A chapter's photo slots. Each slot is a short ordered list (one photo for
 * single slots). Changes are handed to `onChange` with every slot of the
 * chapter, so the server can replace the chapter's draft set in one go.
 */
export function PhotoSlots({
  defs,
  value,
  library,
  fallbackNote,
  onChange,
}: {
  defs: SlotDef[];
  value: Record<string, string[]>;
  library: PickPhoto[];
  fallbackNote: string;
  onChange: (next: Record<string, string[]>) => void;
}) {
  const [picking, setPicking] = useState<SlotDef | null>(null);
  const byId = useMemo(() => new Map(library.map((p) => [p.id, p])), [library]);
  const set = (slot: string, ids: string[]) => onChange({ ...value, [slot]: ids });

  return (
    <div className="flex flex-col gap-6">
      {defs.map((d) => {
        const ids = value[d.slot] ?? [];
        const cap = d.many ? (d.max ?? 8) : 1;
        return (
          <div key={d.slot} className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-4">
              <p className="label text-muted">{d.label}</p>
              <Button variant="quiet" type="button" aria-label={`${ids.length ? "Change" : "Choose"} ${d.label.replace(/ \(.*\)$/, "").toLowerCase()} photo${d.many ? "s" : ""}`} onClick={() => setPicking(d)}>
                {ids.length ? "Change" : "Choose"}
              </Button>
            </div>
            {ids.length ? (
              <ol className="flex flex-wrap gap-3">
                {ids.map((id, i) => {
                  const p = byId.get(id);
                  return (
                    <li key={id} className="group relative w-28">
                      {p ? (
                        // eslint-disable-next-line @next/next/no-img-element -- admin thumbnails, already sized variants
                        <img src={p.thumb} alt={p.alt ?? ""} className="aspect-[4/3] w-full object-cover" />
                      ) : (
                        <div className="flex aspect-[4/3] items-center justify-center bg-base text-small text-muted">Removed</div>
                      )}
                      <p className="mt-1 truncate text-[0.6875rem] text-muted">{p ? (p.unitName ?? "Brand library") : "No longer available"}</p>
                      {p?.hiddenPublicly ? <p className="text-[0.6875rem] text-accent">Not shown until its residence is published</p> : null}
                      <div className="mt-1 flex gap-3">
                        {d.many && i > 0 ? (
                          <button type="button" className="label text-muted hover:text-text" aria-label={`Move photo ${i + 1} earlier`} onClick={() => set(d.slot, swap(ids, i, i - 1))}>
                            ←
                          </button>
                        ) : null}
                        {d.many && i < ids.length - 1 ? (
                          <button type="button" className="label text-muted hover:text-text" aria-label={`Move photo ${i + 1} later`} onClick={() => set(d.slot, swap(ids, i, i + 1))}>
                            →
                          </button>
                        ) : null}
                        <button type="button" className="label text-muted hover:text-danger" aria-label={`Remove photo ${i + 1}`} onClick={() => set(d.slot, ids.filter((x) => x !== id))}>
                          Remove
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-small text-muted">{fallbackNote}</p>
            )}
            {picking?.slot === d.slot ? (
              <Picker
                title={d.label}
                cap={cap}
                initial={ids}
                library={library}
                onClose={() => setPicking(null)}
                onDone={(next) => {
                  setPicking(null);
                  set(d.slot, next);
                }}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function swap(a: string[], i: number, j: number) {
  const b = [...a];
  [b[i], b[j]] = [b[j], b[i]];
  return b;
}

/** Choose photos from any residence or the Brand library. Click order is the display order. */
function Picker({
  title,
  cap,
  initial,
  library,
  onClose,
  onDone,
}: {
  title: string;
  cap: number;
  initial: string[];
  library: PickPhoto[];
  onClose: () => void;
  onDone: (ids: string[]) => void;
}) {
  const [chosen, setChosen] = useState(initial);
  const [source, setSource] = useState("all");
  const sources = useMemo(() => ["all", ...new Set(library.map((p) => p.unitName ?? "Brand library"))], [library]);
  const shown = library.filter((p) => source === "all" || (p.unitName ?? "Brand library") === source);

  const toggle = (id: string) =>
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : cap === 1 ? [id] : c.length < cap ? [...c, id] : c));

  return (
    <Dialog open wide onClose={onClose} title={title}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2" role="group" aria-label="Show photos from">
        {sources.map((s) => (
          <button key={s} type="button" aria-pressed={source === s} onClick={() => setSource(s)}
            className={cx("label", source === s ? "text-accent" : "text-muted hover:text-text")}>
            {s === "all" ? "All" : s}
          </button>
        ))}
      </div>
      <p className="text-small text-muted">
        {cap === 1 ? "Choose one photo." : `Choose up to ${cap}, in the order they should appear (${chosen.length} chosen).`}
      </p>
      {shown.length ? (
        <ul className="grid max-h-[55vh] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-4 md:grid-cols-5">
          {shown.map((p) => {
            const n = chosen.indexOf(p.id);
            return (
              <li key={p.id}>
                <button type="button" aria-pressed={n >= 0} onClick={() => toggle(p.id)}
                  className={cx("relative block w-full text-left outline-offset-2", n >= 0 && "outline outline-2 outline-accent")}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- admin thumbnails */}
                  <img src={p.thumb} alt={p.alt ?? ""} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                  {n >= 0 ? <span className="label absolute top-1 left-1 bg-accent px-1.5 text-base-raised tabular">{cap === 1 ? "✓" : n + 1}</span> : null}
                  <span className="mt-1 block truncate text-[0.6875rem] text-muted">
                    {[p.roomLabel, p.timeOfDay?.toLowerCase(), p.category.toLowerCase()].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted">No ready photos here yet. Upload them on a residence&rsquo;s Photos tab or in Brand photos.</p>
      )}
      <div className="flex flex-wrap gap-4">
        <Button variant="accent" type="button" onClick={() => onDone(chosen)}>
          Use {chosen.length === 1 ? "this photo" : "these photos"}
        </Button>
        <Button variant="quiet" type="button" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </Dialog>
  );
}
