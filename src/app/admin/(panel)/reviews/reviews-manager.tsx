"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteReview, saveReview, setReviewPublished, type ReviewInput } from "@/features/reviews/actions";
import { Dialog, NumberInput, Select, TextArea, TextInput } from "@/ui/admin-kit";
import { Button, Hairline, cx } from "@/ui/primitives";

type Row = { id: string; published: boolean; input: ReviewInput };

const SOURCES = [
  { value: "direct", label: "Direct (message or email to you)" },
  { value: "airbnb", label: "Airbnb" },
  { value: "booking.com", label: "Booking.com" },
  { value: "google", label: "Google" },
  { value: "other", label: "Other" },
];

const EMPTY: ReviewInput = { authorName: "", authorCity: null, quote: "", rating: null, stayedOn: null, source: "direct", sourceUrl: null, unitId: null, sortOrder: 0 };

export function ReviewsManager({ reviews, units, chapterOn }: { reviews: Row[]; units: { id: string; name: string }[]; chapterOn: boolean }) {
  const [editing, setEditing] = useState<{ id: string | null; input: ReviewInput } | null>(null);
  const live = reviews.filter((r) => r.published).length;

  return (
    <div className="flex flex-col gap-12 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex max-w-xl flex-col gap-2">
          <h1 className="display text-display-md">Reviews</h1>
          <p className="text-muted">
            Real guests&rsquo; words only, as they wrote them. They appear in Guest Words on the homepage once published; with none published, that chapter stays hidden.
          </p>
          <p className="label text-muted">
            {reviews.length} review{reviews.length === 1 ? "" : "s"} · {live} published
          </p>
        </div>
        <Button variant="accent" type="button" onClick={() => setEditing({ id: null, input: EMPTY })}>
          Add a review
        </Button>
      </header>

      {!chapterOn ? (
        <p role="status" className="border border-accent/40 p-4 text-small text-text">
          The Guest Words chapter is switched off, so published reviews won&rsquo;t show on the homepage.{" "}
          <Link href="/admin/homepage#ch-GUEST_WORDS" className="text-accent underline underline-offset-4 hover:text-text">
            Turn it on in Homepage
          </Link>
          .
        </p>
      ) : null}

      {reviews.length ? (
        <ul className="flex flex-col">
          {reviews.map((r) => (
            <li key={r.id}>
              <Hairline />
              <ReviewRow row={r} units={units} onEdit={() => setEditing({ id: r.id, input: r.input })} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">No reviews yet. Add one when a guest has written to you, or copy one from a listing site with a link to it.</p>
      )}

      {editing ? <ReviewForm key={editing.id ?? "new"} id={editing.id} initial={editing.input} units={units} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function ReviewRow({ row, units, onEdit }: { row: Row; units: { id: string; name: string }[]; onEdit: () => void }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const r = row.input;
  const unit = units.find((u) => u.id === r.unitId)?.name;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(done);
        router.refresh();
      } else toast.error(res.error);
    });

  return (
    <article className="grid gap-4 py-8 md:grid-cols-[1fr_auto]">
      <div className="flex flex-col gap-2">
        <blockquote className="max-w-2xl text-text">&ldquo;{r.quote}&rdquo;</blockquote>
        <p className="text-small text-muted">
          {[r.authorName, r.authorCity, unit, r.stayedOn?.slice(0, 7), r.rating ? `${r.rating}/5` : null, SOURCES.find((s) => s.value === r.source)?.label.split(" (")[0]]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-5 md:flex-col md:items-end">
        <span className={cx("label", row.published ? "text-ok" : "text-muted")}>{row.published ? "Published" : "Not published"}</span>
        <Button variant="quiet" type="button" disabled={busy}
          onClick={() => run(() => setReviewPublished(row.id, !row.published), row.published ? "Review unpublished" : "Review published")}>
          {row.published ? "Unpublish" : "Publish"}
        </Button>
        <Button variant="quiet" type="button" onClick={onEdit}>
          Edit
        </Button>
        <Button variant="quiet" type="button" disabled={busy} onClick={() => setConfirm(true)}>
          Delete
        </Button>
      </div>
      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Delete this review?">
        <p className="text-muted">It will be removed from the homepage and can&rsquo;t be restored.</p>
        <div className="flex gap-4">
          <Button type="button" disabled={busy} onClick={() => run(() => deleteReview(row.id), "Review deleted")}>
            Delete
          </Button>
          <Button variant="quiet" type="button" onClick={() => setConfirm(false)}>
            Keep it
          </Button>
        </div>
      </Dialog>
    </article>
  );
}

function ReviewForm({ id, initial, units, onClose }: { id: string | null; initial: ReviewInput; units: { id: string; name: string }[]; onClose: () => void }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [real, setReal] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, start] = useTransition();
  const set = (patch: Partial<ReviewInput>) => setV((x) => ({ ...x, ...patch }));

  const submit = () =>
    start(async () => {
      const res = await saveReview(id, v, real);
      if (res.ok) {
        toast.success(id ? "Review saved" : "Review added", { description: id ? undefined : "It isn't published yet." });
        onClose();
        router.refresh();
      } else {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
      }
    });

  return (
    <Dialog open wide onClose={onClose} title={id ? "Edit review" : "Add a review"}>
      <form className="flex flex-col gap-6" onSubmit={(e) => (e.preventDefault(), submit())}>
        <TextArea id="rv-quote" label="The guest's words" rows={5} value={v.quote} maxLength={600} error={errors.quote}
          hint="Exactly as written. Shorten only with an ellipsis (…), never reword." onChange={(e) => set({ quote: e.target.value })} />
        <div className="grid gap-6 sm:grid-cols-2">
          <TextInput id="rv-name" label="Name, as the guest gave it" value={v.authorName} maxLength={60} error={errors.authorName}
            hint="A first name and initial is fine." onChange={(e) => set({ authorName: e.target.value })} />
          <TextInput id="rv-city" label="City (optional)" value={v.authorCity ?? ""} maxLength={60} onChange={(e) => set({ authorCity: e.target.value || null })} />
          <Select id="rv-unit" label="Residence (optional)" value={v.unitId ?? ""} onChange={(e) => set({ unitId: e.target.value || null })}
            options={[{ value: "", label: "Not specific" }, ...units.map((u) => ({ value: u.id, label: u.name }))]} />
          <TextInput id="rv-date" label="Stayed in (optional)" type="date" value={v.stayedOn ?? ""} error={errors.stayedOn} onChange={(e) => set({ stayedOn: e.target.value || null })} />
          <NumberInput id="rv-rating" label="Rating out of 5 (optional)" min={1} max={5} value={v.rating} error={errors.rating}
            hint="Only if the guest gave one." onValue={(n) => set({ rating: n })} />
          <NumberInput id="rv-order" label="Order" min={0} max={999} value={v.sortOrder} hint="Lower numbers show first." onValue={(n) => set({ sortOrder: n ?? 0 })} />
          <Select id="rv-source" label="Where it came from" value={v.source} options={SOURCES} onChange={(e) => set({ source: e.target.value as ReviewInput["source"] })} />
          <TextInput id="rv-url" label="Link to the original (optional)" type="url" value={v.sourceUrl ?? ""} error={errors.sourceUrl}
            onChange={(e) => set({ sourceUrl: e.target.value || null })} />
        </div>
        {!id ? (
          <label className="flex cursor-pointer gap-3 border border-base-line p-4">
            <input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} className="mt-1 accent-[var(--uns-accent)]" />
            <span className="text-small text-text">
              This is a real guest&rsquo;s review, in their own words, and I have their permission or it&rsquo;s already public. (Recorded with your name.)
            </span>
          </label>
        ) : null}
        <div className="flex gap-4">
          <Button variant="accent" type="submit" disabled={busy || (!id && !real)}>
            {busy ? "Saving…" : id ? "Save" : "Add review"}
          </Button>
          <Button variant="quiet" type="button" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
