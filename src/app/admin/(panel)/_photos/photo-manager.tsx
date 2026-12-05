"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, useId } from "react";
import { toast } from "sonner";
import { bulkMovePhotos, deletePhotos, restorePhotos, retryPhoto, reorderPhotos, type Usage } from "@/features/photos/actions";
import type { ManagedPhoto } from "@/features/photos/data";
import { photoSrc } from "@/features/photos/keys";
import { CATEGORIES, CATEGORY_HINT, CATEGORY_LABEL, TIME_LABEL, photoHealth, type Category } from "@/features/photos/meta";
import { Dialog, Select } from "@/ui/admin-kit";
import { Button, cx } from "@/ui/primitives";
import { PhotoEditor } from "./photo-editor";
import { useUploads } from "./use-uploads";

export type Photo = ManagedPhoto;
type Groups = Record<Category, string[]>;

function groupsOf(photos: Photo[], cats: readonly Category[]): Groups {
  const g = Object.fromEntries(CATEGORIES.map((c) => [c, [] as string[]])) as Groups;
  for (const p of photos) (cats.includes(p.category) ? g[p.category] : g[cats[0]]).push(p.id);
  return g;
}

export function PhotoManager({
  unitId,
  unitName,
  photos,
  units,
  roomLabels,
  canDelete,
}: {
  unitId: string | null;
  unitName: string | null;
  photos: Photo[];
  units: { id: string; name: string }[];
  roomLabels: string[];
  canDelete: boolean;
}) {
  const dndId = useId(); // stable ids: dnd-kit's own counter differs between server and browser
  const router = useRouter();
  const brand = unitId === null;
  const cats: readonly Category[] = brand ? ["BRAND"] : CATEGORIES.filter((c) => c !== "BRAND");
  const byId = new Map(photos.map((p) => [p.id, p]));
  const [, start] = useTransition();
  const { queue, add, clearFinished } = useUploads(unitId);

  // Local order while dragging/saving; falls back to server order whenever fresh data arrives.
  const [local, setLocal] = useState<{ base: Photo[]; groups: Groups } | null>(null);
  const groups = local && local.base === photos ? local.groups : groupsOf(photos, cats);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [replacementAsk, setReplacementAsk] = useState<{ ids: string[]; needs: { photoId: string; usages: Usage[] }[] } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // While anything is processing, poll so tiles turn from shimmer to photo by themselves.
  const busy = photos.some((p) => p.status === "PROCESSING" || p.status === "UPLOADING");
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [busy, router]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const containerOf = (id: string, g: Groups) => (cats.includes(id as Category) ? (id as Category) : cats.find((c) => g[c].includes(id)));

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
    setLocal({ base: photos, groups });
  }
  function onDragOver(e: DragOverEvent) {
    const over = e.over?.id ? String(e.over.id) : null;
    if (!over) return;
    setLocal((cur) => {
      const g = cur?.groups ?? groups;
      const from = containerOf(String(e.active.id), g);
      const to = containerOf(over, g);
      if (!from || !to || from === to) return cur;
      const idx = cats.includes(over as Category) ? g[to].length : g[to].indexOf(over);
      return {
        base: photos,
        groups: { ...g, [from]: g[from].filter((x) => x !== e.active.id), [to]: [...g[to].slice(0, idx), String(e.active.id), ...g[to].slice(idx)] },
      };
    });
  }
  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const g = local?.groups ?? groups;
    const over = e.over?.id ? String(e.over.id) : null;
    const c = containerOf(String(e.active.id), g);
    let next = g;
    if (over && c && g[c].includes(over)) {
      next = { ...g, [c]: arrayMove(g[c], g[c].indexOf(String(e.active.id)), g[c].indexOf(over)) };
    }
    const before = groupsOf(photos, cats);
    if (JSON.stringify(next) === JSON.stringify(before)) return setLocal(null);
    setLocal({ base: photos, groups: next });
    start(async () => {
      const res = await reorderPhotos(unitId, Object.fromEntries(cats.map((k) => [k, next[k]])));
      if (!res.ok) {
        setLocal(null);
        return void toast.error(res.error);
      }
      toast("Order saved", {
        action: {
          label: "Undo",
          onClick: () =>
            start(async () => {
              await reorderPhotos(unitId, Object.fromEntries(cats.map((k) => [k, before[k]])));
              router.refresh();
            }),
        },
      });
      router.refresh();
    });
  }

  function remove(ids: string[], replacements?: Record<string, string>) {
    start(async () => {
      const res = await deletePhotos(ids, replacements);
      if (!res.ok) return void toast.error(res.error);
      if (res.needsReplacement.length) return setReplacementAsk({ ids, needs: res.needsReplacement });
      setReplacementAsk(null);
      setSelected(new Set());
      setEditing(null);
      toast(`${ids.length === 1 ? "Photo" : `${ids.length} photos`} moved to Trash`, {
        action: {
          label: "Undo",
          onClick: () =>
            start(async () => {
              const r = await restorePhotos(ids);
              toast(r.ok ? "Restored" : r.error);
              router.refresh();
            }),
        },
      });
      router.refresh();
    });
  }

  function bulk(to: { category?: Category; unitId?: string | null }, label: string) {
    const ids = [...selected];
    start(async () => {
      const res = await bulkMovePhotos(ids, to);
      if (!res.ok) return void toast.error(res.error);
      setSelected(new Set());
      toast(label);
      router.refresh();
    });
  }

  const health = brand ? [] : photoHealth(photos);
  const editingPhoto = editing ? byId.get(editing) : null;

  return (
    <div className="flex flex-col gap-12">
      {/* Upload zone */}
      <section
        aria-label="Upload photos"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files.length) void add([...e.dataTransfer.files]);
        }}
        className={cx("flex flex-col items-center gap-3 border border-dashed px-6 py-10 text-center transition-colors", dragOver ? "border-accent bg-accent/5" : "border-text/25")}
      >
        <p className="display text-3xl">Drop photos here</p>
        <p className="max-w-md text-small text-muted">
          JPG, PNG, HEIC (iPhone) or WebP, at least 1600px on the long side, up to 50 MB each. Uploads resume if your connection drops.
        </p>
        <Button variant="line" onClick={() => fileInput.current?.click()}>
          Choose photos
        </Button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
          className="sr-only"
          onChange={(e) => {
            if (e.target.files?.length) void add([...e.target.files]);
            e.target.value = "";
          }}
        />
      </section>

      {queue.length ? (
        <section aria-label="Upload progress" className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <p className="label text-muted">Uploads</p>
            <button className="label text-muted hover:text-text" onClick={clearFinished}>
              Clear finished
            </button>
          </div>
          <ul className="flex flex-col divide-y divide-base-line border-y border-base-line">
            {queue.map((q) => (
              <li key={q.key} className="flex flex-col gap-2 py-3">
                <div className="flex items-center justify-between gap-4 text-small">
                  <span className="truncate text-text">{q.name}</span>
                  <span className={cx("label tabular shrink-0", q.state === "error" ? "text-danger" : "text-muted")}>
                    {q.state === "checking" ? "Checking" : q.state === "uploading" ? `${Math.round(q.progress * 100)}%` : q.state === "done" ? "Uploaded" : "Failed"}
                  </span>
                </div>
                {q.state === "uploading" ? (
                  <div className="h-px w-full bg-base-line" role="progressbar" aria-label={`Uploading ${q.name}`} aria-valuenow={Math.round(q.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-px bg-accent transition-[width]" style={{ width: `${q.progress * 100}%` }} />
                  </div>
                ) : null}
                {q.error ? <p className="text-small text-danger">{q.error}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!brand ? (
        <section aria-labelledby="health" className="flex flex-col gap-3">
          <h2 id="health" className="label text-muted">Photo checklist</h2>
          <ul className="grid grid-cols-1 gap-x-10 gap-y-2 md:grid-cols-2">
            {health.map((h) => (
              <li key={h.key} className="flex gap-3 text-small">
                <span aria-hidden className={h.ok ? "text-ok" : "text-accent"}>{h.ok ? "●" : "○"}</span>
                <span>
                  <span className={h.ok ? "text-muted" : "text-text"}>{h.label}</span>
                  {h.detail && !h.ok ? <span className="block text-muted">{h.detail}</span> : null}
                </span>
                <span className="sr-only">{h.ok ? "done" : "to do"}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {selected.size ? (
        <div className="sticky top-14 z-20 flex flex-wrap items-center gap-x-6 gap-y-3 border border-accent/50 bg-base-raised px-5 py-3">
          <span className="label tabular text-text">{selected.size} selected</span>
          {!brand ? (
            <Select label="Move to category" className="w-44" value="" options={[{ value: "", label: "Choose…" }, ...cats.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))]}
              onChange={(e) => e.target.value && bulk({ category: e.target.value as Category }, `Moved to ${CATEGORY_LABEL[e.target.value as Category]}`)} />
          ) : null}
          <Select label="Move to property" className="w-56" value=""
            options={[{ value: "", label: "Choose…" }, ...(brand ? [] : [{ value: "__brand", label: "Brand library" }]), ...units.filter((u) => u.id !== unitId).map((u) => ({ value: u.id, label: u.name }))]}
            onChange={(e) => e.target.value && bulk({ unitId: e.target.value === "__brand" ? null : e.target.value }, "Moved")} />
          {canDelete ? (
            <Button variant="quiet" className="text-danger" onClick={() => remove([...selected])}>
              Delete
            </Button>
          ) : null}
          <Button variant="quiet" className="ml-auto" onClick={() => setSelected(new Set())}>
            Clear selection
          </Button>
        </div>
      ) : null}

      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => (setActiveId(null), setLocal(null))}>
        {cats.map((c) => (
          <Group key={c} category={c} ids={groups[c]} brand={brand}>
            {groups[c].map((id) => {
              const p = byId.get(id);
              return p ? (
                <Tile
                  key={id}
                  photo={p}
                  selected={selected.has(id)}
                  onSelect={(on) => setSelected((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; })}
                  onOpen={() => setEditing(id)}
                  onRetry={() => start(async () => { const r = await retryPhoto(id); toast(r.ok ? "Trying again" : r.error); router.refresh(); })}
                />
              ) : null;
            })}
          </Group>
        ))}
        <DragOverlay>{activeId && byId.get(activeId) ? <Thumb photo={byId.get(activeId)!} lifted /> : null}</DragOverlay>
      </DndContext>

      {editingPhoto ? (
        <PhotoEditor
          key={editingPhoto.id}
          photo={editingPhoto}
          unitName={unitName}
          brand={brand}
          roomLabels={roomLabels}
          canDelete={canDelete}
          onClose={() => setEditing(null)}
          onDelete={(id) => remove([id])}
        />
      ) : null}

      <ReplacementDialog
        ask={replacementAsk}
        photos={photos}
        onCancel={() => setReplacementAsk(null)}
        onConfirm={(map) => replacementAsk && remove(replacementAsk.ids, map)}
      />
    </div>
  );
}

function Group({ category, ids, brand, children }: { category: Category; ids: string[]; brand: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: category });
  return (
    <section aria-labelledby={`g-${category}`} className="flex flex-col gap-4">
      {!brand ? (
        <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-base-line pb-2">
          <h2 id={`g-${category}`} className="display text-3xl">
            {CATEGORY_LABEL[category]} <span className="label tabular align-middle text-muted">{ids.length}</span>
          </h2>
          <p className="text-small text-muted">{CATEGORY_HINT[category]}</p>
        </header>
      ) : null}
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        <ul ref={setNodeRef} className={cx("grid min-h-28 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5", isOver && "outline outline-1 outline-accent/50")}>
          {children}
          {ids.length === 0 ? <li className="col-span-full flex items-center text-small text-muted/70">Drag photos here</li> : null}
        </ul>
      </SortableContext>
    </section>
  );
}

function Thumb({ photo: p, lifted }: { photo: Photo; lifted?: boolean }) {
  return (
    <div className={cx("relative aspect-[4/3] overflow-hidden bg-base-raised", lifted && "shadow-[0_24px_60px_-20px_color-mix(in_oklab,var(--uns-text)_40%,transparent)] ring-1 ring-accent")}
      style={{ backgroundColor: p.dominantColor ?? undefined }}>
      {p.status === "READY" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoSrc(p, 480)} alt={p.altText ?? ""} loading="lazy" draggable={false} className="h-full w-full object-cover"
          style={{ objectPosition: `${p.focalX * 100}% ${p.focalY * 100}%` }} />
      ) : p.status === "FAILED" ? null : (
        <div className="shimmer h-full w-full" aria-label="Processing" />
      )}
    </div>
  );
}

function Tile({ photo: p, selected, onSelect, onOpen, onRetry }: { photo: Photo; selected: boolean; onSelect: (on: boolean) => void; onOpen: () => void; onRetry: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: p.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cx("group relative flex flex-col gap-1.5", isDragging && "opacity-30")}>
      <div {...attributes} {...listeners} className={cx("relative cursor-grab touch-manipulation", selected && "ring-2 ring-accent")}
        aria-label={`${p.originalName}. Drag to reorder, or press Enter to edit.`}
        onKeyDown={(e) => {
          if (e.key === "Enter") onOpen();
          listeners?.onKeyDown?.(e);
        }}
        onClick={onOpen}
      >
        <Thumb photo={p} />
        {p.status === "FAILED" ? (
          <div className="absolute inset-0 flex flex-col items-start justify-end gap-2 bg-base/85 p-3">
            <p className="line-clamp-3 text-[0.7rem] leading-snug text-danger">{p.error ?? "Processing failed"}</p>
            <button className="label text-text underline-offset-4 hover:underline" onClick={(e) => { e.stopPropagation(); onRetry(); }}>
              Retry
            </button>
          </div>
        ) : null}
        {p.isCover ? <span className="label absolute top-2 left-2 bg-base/80 px-1.5 py-0.5 text-[0.6rem] text-accent">Cover</span> : null}
        {p.timeOfDay ? <span className="label absolute right-2 bottom-2 bg-base/80 px-1.5 py-0.5 text-[0.6rem] text-text">{TIME_LABEL[p.timeOfDay]}</span> : null}
      </div>
      <label className="absolute top-2 right-2 flex size-7 items-center justify-center bg-base/70 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:has-checked:opacity-100" onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" checked={selected} onChange={(e) => onSelect(e.target.checked)} aria-label={`Select ${p.originalName}`} className="accent-[var(--uns-accent)]" />
      </label>
      <p className="truncate text-[0.7rem] text-muted">
        {p.roomLabel ?? (p.status === "READY" ? p.originalName : p.status === "FAILED" ? "Failed" : "Processing…")}
        {p.status === "READY" && !p.altText ? <span className="ml-2 text-accent">· no alt text</span> : null}
      </p>
    </li>
  );
}

function ReplacementDialog({
  ask,
  photos,
  onCancel,
  onConfirm,
}: {
  ask: { ids: string[]; needs: { photoId: string; usages: Usage[] }[] } | null;
  photos: Photo[];
  onCancel: () => void;
  onConfirm: (map: Record<string, string>) => void;
}) {
  const [map, setMap] = useState<Record<string, string>>({});
  if (!ask) return null;
  const candidates = photos.filter((p) => p.status === "READY" && !ask.ids.includes(p.id));
  const byId = new Map(photos.map((p) => [p.id, p]));
  return (
    <Dialog open onClose={onCancel} title="Choose a replacement first">
      <p className="text-muted">
        {ask.needs.length === 1 ? "This photo is" : "These photos are"} in use. Pick what takes {ask.needs.length === 1 ? "its" : "their"} place, then delete.
      </p>
      {ask.needs.map((n) => (
        <div key={n.photoId} className="flex flex-col gap-3 border-t border-base-line pt-4">
          <p className="text-small text-text">{byId.get(n.photoId)?.originalName}</p>
          <p className="text-small text-muted">{n.usages.map((u) => u.label).join(" · ")}</p>
          {candidates.length === 0 ? (
            <p className="text-small text-danger">Upload another photo first. There&apos;s nothing to replace it with.</p>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {candidates.slice(0, 16).map((c) => (
                <button key={c.id} type="button" aria-pressed={map[n.photoId] === c.id} onClick={() => setMap((m) => ({ ...m, [n.photoId]: c.id }))}
                  className={cx("aspect-[4/3] overflow-hidden border-2", map[n.photoId] === c.id ? "border-accent" : "border-transparent")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoSrc(c, 480)} alt={c.altText ?? c.originalName} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <div className="flex gap-6">
        <Button variant="line" className="border-danger text-danger" disabled={ask.needs.some((n) => !map[n.photoId])} onClick={() => onConfirm(map)}>
          Replace and delete
        </Button>
        <Button variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Dialog>
  );
}
