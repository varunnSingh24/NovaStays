"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, useId } from "react";
import { toast } from "sonner";
import { createUnit, reorderUnits } from "@/features/units/actions";
import { UNIT_TYPE_LABEL } from "@/features/units/editable";
import { photoSrc, type PhotoForUrl } from "@/features/photos/keys";
import { StatusBadge } from "@/ui/admin-kit";
import { Button, cx } from "@/ui/primitives";

export type PropertyRow = {
  id: string;
  number: number;
  name: string;
  slug: string;
  type: keyof typeof UNIT_TYPE_LABEL;
  status: string;
  needsInfo: number;
  hasDraft: boolean;
  photoCount: number;
  processing: number;
  cover: (PhotoForUrl & { blurDataUrl: string | null }) | null;
  nextBooking: { checkIn: string; checkOut: string } | null;
};

const FILTERS = ["ALL", "DRAFT", "PUBLISHED", "HIDDEN", "ARCHIVED"] as const;
const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export function PropertyList({ rows: initial, canCreate }: { rows: PropertyRow[]; canCreate: boolean }) {
  const dndId = useId(); // stable ids: dnd-kit's own counter differs between server and browser
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("ALL");
  const [pending, start] = useTransition();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const visible = useMemo(
    () =>
      rows.filter(
        (r) =>
          (filter === "ALL" || r.status === filter) &&
          (!q || `${r.name} ${r.slug} ${UNIT_TYPE_LABEL[r.type]}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [rows, q, filter],
  );
  const canReorder = filter === "ALL" && !q;

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const before = rows;
    const from = rows.findIndex((r) => r.id === e.active.id);
    const to = rows.findIndex((r) => r.id === e.over!.id);
    const next = arrayMove(rows, from, to).map((r, i) => ({ ...r, number: i + 1 }));
    setRows(next);
    start(async () => {
      const res = await reorderUnits(next.map((r) => r.id));
      if (!res.ok) {
        setRows(before);
        toast.error(res.error);
        return;
      }
      toast("Order saved", {
        description: "The homepage Collection follows this order.",
        action: {
          label: "Undo",
          onClick: async () => {
            setRows(before);
            const undo = await reorderUnits(before.map((r) => r.id));
            toast(undo.ok ? "Order restored" : undo.error);
          },
        },
      });
    });
  }

  return (
    <section className="flex flex-col gap-8" aria-label="Properties">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:gap-10">
          <label className="flex flex-col gap-2">
            <span className="label text-stone">Search</span>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name, type or address"
              className="w-full border-0 border-b border-bone/25 bg-transparent pb-2 text-bone outline-none placeholder:text-stone/50 focus:border-brass md:w-72"
            />
          </label>
          <div role="radiogroup" aria-label="Filter by status" className="flex flex-wrap gap-x-5 gap-y-2">
            {FILTERS.map((f) => (
              <button
                key={f}
                role="radio"
                aria-checked={filter === f}
                onClick={() => setFilter(f)}
                className={cx("label border-b pb-1", filter === f ? "border-brass text-bone" : "border-transparent text-stone hover:text-bone")}
              >
                {f === "ALL" ? "All" : f.charAt(0) + f.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
        {canCreate ? (
          <Button
            variant="line"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await createUnit();
                if (!res.ok) return void toast.error(res.error);
                toast("Property created as a draft");
                router.push(`/admin/properties/${res.id}/basics`);
              })
            }
          >
            New property
          </Button>
        ) : null}
      </div>

      {!canReorder ? <p className="text-small text-stone">Clear the search and filter to reorder.</p> : null}

      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={visible.map((r) => r.id)} strategy={verticalListSortingStrategy}>
          <ol className="flex flex-col border-t border-ink-line">
            {visible.map((r) => (
              <Row key={r.id} row={r} draggable={canReorder} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {visible.length === 0 ? <p className="py-10 text-stone">No properties match.</p> : null}
    </section>
  );
}

function Row({ row: r, draggable }: { row: PropertyRow; draggable: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: r.id, disabled: !draggable });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cx("relative grid grid-cols-[auto_5rem_1fr] items-center gap-x-5 border-b border-ink-line py-4 md:grid-cols-[auto_7rem_1fr_auto]", isDragging && "z-10 bg-ink-soft")}
    >
      <button
        {...attributes}
        {...listeners}
        disabled={!draggable}
        aria-label={`Reorder ${r.name}`}
        className="label tabular flex h-12 w-8 cursor-grab touch-none items-center justify-center text-stone hover:text-bone disabled:cursor-default disabled:opacity-40"
      >
        {String(r.number).padStart(2, "0")}
      </button>
      <Link href={`/admin/properties/${r.id}/basics`} className="block aspect-[4/3] w-20 overflow-hidden bg-ink-soft md:w-28" tabIndex={-1} aria-hidden>
        {r.cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoSrc(r.cover, 480)}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
            style={r.cover.blurDataUrl ? { backgroundImage: `url(${r.cover.blurDataUrl})`, backgroundSize: "cover" } : undefined}
          />
        ) : (
          <span className="label flex h-full items-center justify-center text-[0.6rem] text-stone/60">No photo</span>
        )}
      </Link>
      <div className="flex min-w-0 flex-col gap-2">
        <Link href={`/admin/properties/${r.id}/basics`} className="display truncate text-2xl hover:text-brass md:text-3xl">
          {r.name}
        </Link>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-stone">
          <StatusBadge status={r.status} />
          <span>{UNIT_TYPE_LABEL[r.type]}</span>
          <span className="tabular">
            {r.photoCount} photo{r.photoCount === 1 ? "" : "s"}
            {r.processing ? ` · ${r.processing} processing` : ""}
          </span>
          {r.hasDraft ? <span className="label text-brass">Unpublished changes</span> : null}
          {r.needsInfo ? <span className="label text-brass">Needs info · {r.needsInfo}</span> : null}
        </div>
      </div>
      <p className="col-span-3 mt-2 text-small text-stone md:col-span-1 md:mt-0 md:text-right">
        {r.nextBooking ? (
          <>
            Next stay <span className="tabular text-bone">{fmt(r.nextBooking.checkIn)} → {fmt(r.nextBooking.checkOut)}</span>
          </>
        ) : (
          "No upcoming stays"
        )}
      </p>
    </li>
  );
}
