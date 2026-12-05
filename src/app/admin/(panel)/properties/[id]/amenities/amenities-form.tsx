"use client";

import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState, useTransition, useId } from "react";
import { toast } from "sonner";
import type { UnitFields } from "@/features/units/editable";
import { createAmenity } from "@/features/units/settings-actions";
import { SaveState, TextInput } from "@/ui/admin-kit";
import { Button, cx } from "@/ui/primitives";
import { useDraftForm } from "../use-draft-form";

type Amenity = { id: string; name: string; group: string; isCustom: boolean };

export function AmenitiesForm({ unitId, initial, master: initialMaster }: { unitId: string; initial: Pick<UnitFields, "amenities">; master: Amenity[] }) {
  const dndId = useId(); // stable ids: dnd-kit's own counter differs between server and browser
  const { values, set, state } = useDraftForm(unitId, initial);
  const [master, setMaster] = useState(initialMaster);
  const [custom, setCustom] = useState({ name: "", group: "Comfort" });
  const [pending, start] = useTransition();
  const selected = values.amenities;
  const byId = new Map(master.map((a) => [a.id, a]));
  const groups = [...new Set(master.map((a) => a.group))];
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const toggle = (id: string) =>
    set("amenities", selected.some((s) => s.amenityId === id) ? selected.filter((s) => s.amenityId !== id) : [...selected, { amenityId: id, note: null }]);

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = selected.findIndex((s) => s.amenityId === e.active.id);
    const to = selected.findIndex((s) => s.amenityId === e.over!.id);
    set("amenities", arrayMove(selected, from, to));
  }

  return (
    <div className="grid max-w-6xl grid-cols-1 gap-16 lg:grid-cols-[1fr_1fr]">
      <section className="flex flex-col gap-8" aria-labelledby="pick">
        <div className="flex items-baseline justify-between">
          <h2 id="pick" className="label text-muted">Choose from the list</h2>
          <SaveState state={state} />
        </div>
        {groups.map((g) => (
          <fieldset key={g} className="flex flex-col gap-3">
            <legend className="display mb-2 text-2xl">{g}</legend>
            {master
              .filter((a) => a.group === g)
              .map((a) => {
                const on = selected.some((s) => s.amenityId === a.id);
                return (
                  <label key={a.id} className="flex cursor-pointer items-center gap-3 text-text">
                    <input type="checkbox" checked={on} onChange={() => toggle(a.id)} className="size-4 accent-[var(--uns-accent)]" />
                    <span className={cx(!on && "text-muted")}>{a.name}</span>
                    {a.isCustom ? <span className="label text-[0.6rem] text-muted/70">custom</span> : null}
                  </label>
                );
              })}
          </fieldset>
        ))}
        <form
          className="flex flex-col gap-4 border-t border-base-line pt-6"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await createAmenity(custom);
              if (!res.ok) return void toast.error(res.error);
              setMaster((m) => (m.some((x) => x.id === res.id) ? m : [...m, { id: res.id, name: res.name, group: res.group, isCustom: true }]));
              if (!selected.some((s) => s.amenityId === res.id)) set("amenities", [...selected, { amenityId: res.id, note: null }]);
              setCustom((c) => ({ ...c, name: "" }));
              toast(`Added “${res.name}”`);
            });
          }}
        >
          <p className="label text-muted">Add your own</p>
          <div className="grid grid-cols-[1fr_10rem_auto] items-end gap-4">
            <TextInput label="Amenity" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} placeholder="Record player" />
            <TextInput label="Group" value={custom.group} onChange={(e) => setCustom({ ...custom, group: e.target.value })} list="amenity-groups" />
            <datalist id="amenity-groups">
              {groups.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
            <Button type="submit" variant="line" disabled={pending || custom.name.trim().length < 2}>
              Add
            </Button>
          </div>
        </form>
      </section>

      <section className="flex flex-col gap-6" aria-labelledby="order">
        <h2 id="order" className="label text-muted">
          On the property page · drag to order · {selected.length}
        </h2>
        {selected.length === 0 ? <p className="text-muted">Nothing chosen yet.</p> : null}
        <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={selected.map((s) => s.amenityId)} strategy={verticalListSortingStrategy}>
            <ol className="flex flex-col border-t border-base-line">
              {selected.map((s) => (
                <SelectedRow
                  key={s.amenityId}
                  id={s.amenityId}
                  name={byId.get(s.amenityId)?.name ?? "Unknown"}
                  note={s.note ?? ""}
                  onNote={(note) => set("amenities", selected.map((x) => (x.amenityId === s.amenityId ? { ...x, note } : x)))}
                  onRemove={() => toggle(s.amenityId)}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      </section>
    </div>
  );
}

function SelectedRow({ id, name, note, onNote, onRemove }: { id: string; name: string; note: string; onNote: (n: string) => void; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cx("grid grid-cols-[auto_1fr_auto] items-center gap-4 border-b border-base-line py-3", isDragging && "bg-base-raised")}>
      <button {...attributes} {...listeners} aria-label={`Reorder ${name}`} className="label cursor-grab touch-none px-1 text-muted">
        ⋮⋮
      </button>
      <div className="flex flex-col gap-1">
        <span className="display text-xl">{name}</span>
        <input
          aria-label={`Note for ${name}`}
          value={note}
          maxLength={80}
          placeholder="Optional detail, e.g. Nespresso Vertuo"
          onChange={(e) => onNote(e.target.value)}
          className="border-0 bg-transparent text-small text-muted outline-none placeholder:text-muted/40 focus:text-text"
        />
      </div>
      <Button variant="quiet" aria-label={`Remove ${name}`} onClick={onRemove}>
        Remove
      </Button>
    </li>
  );
}
