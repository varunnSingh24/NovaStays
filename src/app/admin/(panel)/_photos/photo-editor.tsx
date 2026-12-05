"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { completeReplace, originalDownloadUrl, setCover, startReplace, updatePhoto } from "@/features/photos/actions";
import { CATEGORIES, CATEGORY_LABEL, COMMON_ROOMS, TIMES, TIME_LABEL, suggestAlt, type Category, type TimeOfDay } from "@/features/photos/meta";
import { uploadFile } from "@/features/photos/upload-client";
import { Dialog, Select, TextArea, TextInput } from "@/ui/admin-kit";
import { Button } from "@/ui/primitives";
import { FocalPicker } from "./focal-picker";
import type { Photo } from "./photo-manager";

export function PhotoEditor({
  photo,
  unitName,
  brand,
  roomLabels,
  canDelete,
  onClose,
  onDelete,
}: {
  photo: Photo;
  unitName: string | null;
  brand: boolean;
  roomLabels: string[];
  canDelete: boolean;
  onClose: () => void;
  onDelete: (id: string) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [p, setP] = useState(photo);
  const [replacing, setReplacing] = useState<number | null>(null);
  const suggested = suggestAlt({ category: p.category, roomLabel: p.roomLabel, timeOfDay: p.timeOfDay, caption: p.caption }, brand ? null : unitName);

  /** Save one field immediately; revert on failure. */
  function save<K extends "category" | "roomLabel" | "timeOfDay" | "altText" | "caption" | "focalX" | "focalY">(patch: Pick<Photo, K>) {
    const before = p;
    setP((x) => ({ ...x, ...patch }));
    start(async () => {
      const res = await updatePhoto(p.id, patch);
      if (!res.ok) {
        setP(before);
        return void toast.error(res.error);
      }
      router.refresh();
    });
  }

  function replace(file: File) {
    start(async () => {
      const res = await startReplace(p.id, { name: file.name, size: file.size, type: file.type });
      if (!res.ok) return void toast.error(res.error);
      setReplacing(0);
      try {
        await uploadFile(file, res.target, setReplacing).done;
        const done = await completeReplace(p.id, res.key, file.name);
        if (!done.ok) throw new Error(done.error);
        toast("Replaced. The new file is processing; labels, alt text and position are kept.");
        router.refresh();
        onClose();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Replace failed");
      } finally {
        setReplacing(null);
      }
    });
  }

  const ready = p.status === "READY";
  const rooms = [...new Set([...COMMON_ROOMS, ...roomLabels])];

  return (
    <Dialog open onClose={onClose} title={p.originalName}>
      <div className="flex max-h-[78vh] flex-col gap-8 overflow-y-auto pr-1">
        {ready ? (
          <FocalPicker photo={p} focal={{ x: p.focalX, y: p.focalY }} onChange={(f) => save({ focalX: f.x, focalY: f.y })} />
        ) : (
          <p className="text-muted">{p.status === "FAILED" ? p.error : "Still processing. You can edit the details meanwhile."}</p>
        )}

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          {!brand ? (
            <Select label="Category" value={p.category} options={CATEGORIES.filter((c) => c !== "BRAND").map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
              onChange={(e) => save({ category: e.target.value as Category })} />
          ) : null}
          <TextInput label={brand ? "Label" : "Room"} list="room-labels" defaultValue={p.roomLabel ?? ""} placeholder={brand ? "The building" : "Bedroom 1"}
            onBlur={(e) => e.target.value !== (p.roomLabel ?? "") && save({ roomLabel: e.target.value || null })} />
          <datalist id="room-labels">
            {rooms.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
          <Select label="Time of day" value={p.timeOfDay ?? ""} options={[{ value: "", label: "Not tagged" }, ...TIMES.map((t) => ({ value: t, label: TIME_LABEL[t] }))]}
            onChange={(e) => save({ timeOfDay: (e.target.value || null) as TimeOfDay | null })} />
        </div>

        <div className="flex flex-col gap-3">
          <TextArea key={`alt-${p.altText ?? ""}`} label="Alt text" rows={2} defaultValue={p.altText ?? ""} maxLength={250}
            hint="Describes the photo for screen readers and Google. What would you say if describing it on the phone?"
            onBlur={(e) => e.target.value !== (p.altText ?? "") && save({ altText: e.target.value || null })} />
          {suggested !== p.altText ? (
            <button type="button" className="self-start text-left text-small text-muted hover:text-text" onClick={() => save({ altText: suggested })}>
              <span className="label mr-2 text-accent">Use suggestion</span>“{suggested}”
            </button>
          ) : null}
        </div>
        <TextInput label="Caption" defaultValue={p.caption ?? ""} maxLength={200} placeholder="Optional, shown under the photo"
          onBlur={(e) => e.target.value !== (p.caption ?? "") && save({ caption: e.target.value || null })} />

        <div className="flex flex-wrap items-center gap-x-6 gap-y-4 border-t border-base-line pt-6">
          {!brand && ready && !p.isCover ? (
            <Button variant="line" disabled={pending} onClick={() => start(async () => {
              const res = await setCover(p.id);
              if (!res.ok) return void toast.error(res.error);
              setP((x) => ({ ...x, isCover: true }));
              toast("Cover photo set");
              router.refresh();
            })}>
              Set as cover
            </Button>
          ) : null}
          {p.isCover ? <span className="label text-accent">Cover photo</span> : null}
          <label className="label cursor-pointer text-muted hover:text-text">
            {replacing != null ? `Replacing… ${Math.round(replacing * 100)}%` : "Replace file"}
            <input type="file" accept="image/*,.heic,.heif" className="sr-only" disabled={pending} onChange={(e) => e.target.files?.[0] && replace(e.target.files[0])} />
          </label>
          <Button variant="quiet" onClick={() => start(async () => {
            const res = await originalDownloadUrl(p.id);
            if (!res.ok) return void toast.error(res.error);
            window.location.assign(res.url);
          })}>
            Download original
          </Button>
          {canDelete ? (
            <Button variant="quiet" className="text-danger" onClick={() => onDelete(p.id)}>
              Delete
            </Button>
          ) : null}
          <Button variant="quiet" className="ml-auto" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
