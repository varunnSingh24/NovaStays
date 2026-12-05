"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  discardHomepageDrafts,
  publishHomepage,
  saveChapterDraft,
  saveChapterPhotos,
  setChapterEnabled,
  setFeaturedFloorPlan,
} from "@/features/homepage/actions";
import type { EditorChapter, HomepageEditorData } from "@/features/homepage/editor-data";
import { CHAPTER_META, CHAPTER_SLOTS, type ChapterContent, type ChapterKey } from "@/features/homepage/schema";
import { Dialog, SaveState, Select } from "@/ui/admin-kit";
import { Button, Hairline, cx } from "@/ui/primitives";
import { ChapterCopy } from "./chapter-copy";
import { PhotoSlots } from "./photo-slots";

type Save = { kind: "idle" | "saving" | "saved" | "error"; at?: string; message?: string };

const FALLBACK: Partial<Record<ChapterKey, string>> = {
  PRELOADER: "Empty: uses the published residences' cover photos.",
  ARRIVAL: "Empty: uses the first published residence's cover photo.",
  MANIFESTO: "Empty: uses a residence cover, heavily blurred.",
  DAY: "Empty: uses a residence photo tagged with this time of day, if there is one.",
  DETAILS: "Empty: uses residence photos in the Detail category.",
  RESERVE: "Empty: uses the Night photo from A Day at Urban Nova.",
};

export function HomepageEditor({ data }: { data: HomepageEditorData }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const drafts = data.chapters.filter((c) => c.hasDraft);

  const publish = () =>
    start(async () => {
      const res = await publishHomepage();
      if (res.ok) {
        toast.success("Homepage published", { description: `${res.published.length} chapter${res.published.length === 1 ? "" : "s"} updated.` });
        router.refresh();
      } else toast.error(res.error);
    });

  const discard = () =>
    start(async () => {
      const res = await discardHomepageDrafts();
      setConfirmDiscard(false);
      // Reload so every field shows the published copy again (cards keep local state).
      if (res.ok) window.location.reload();
      else toast.error(res.error);
    });

  return (
    <div className="flex flex-col gap-12 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="flex flex-col gap-2">
            <h1 className="display text-display-md">Homepage</h1>
            <p className="max-w-xl text-muted">
              Copy and photo changes are saved as drafts. See them in the preview, then publish. Showing or hiding a chapter, and the featured floor plan, apply straight away.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a href="/preview/home" target="_blank" rel="noopener" className="label text-text underline-offset-[6px] hover:underline">
              Open preview ↗
            </a>
            {drafts.length ? (
              <Button variant="quiet" type="button" disabled={pending} onClick={() => setConfirmDiscard(true)}>
                Discard drafts
              </Button>
            ) : null}
            <Button variant="accent" type="button" disabled={pending || !drafts.length} onClick={publish}>
              {pending ? "Publishing…" : drafts.length ? `Publish ${drafts.length} chapter${drafts.length === 1 ? "" : "s"}` : "Nothing to publish"}
            </Button>
          </div>
        </div>
        {drafts.length ? (
          <p className="label text-accent" role="status">
            Unpublished changes: {drafts.map((c) => CHAPTER_META[c.key].title).join(", ")}
          </p>
        ) : null}
      </header>

      <ol className="flex flex-col">
        {data.chapters.map((c) => (
          <li key={c.key}>
            <Hairline />
            <ChapterCard chapter={c} data={data} />
          </li>
        ))}
      </ol>

      <Dialog open={confirmDiscard} onClose={() => setConfirmDiscard(false)} title="Discard every draft?">
        <p className="text-muted">The copy and photo changes you haven&rsquo;t published will be lost. The live homepage stays as it is.</p>
        <div className="flex gap-4">
          <Button type="button" disabled={pending} onClick={discard}>
            Discard drafts
          </Button>
          <Button variant="quiet" type="button" onClick={() => setConfirmDiscard(false)}>
            Keep them
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function ChapterCard({ chapter: c, data }: { chapter: EditorChapter; data: HomepageEditorData }) {
  const router = useRouter();
  const meta = CHAPTER_META[c.key];
  const [enabled, setEnabled] = useState(c.enabled);
  const [busy, start] = useTransition();
  const copy = useChapterDraft(c.key, c.content as ChapterContent<ChapterKey>);
  const [slots, setSlots] = useState(c.slots);
  const [photoState, setPhotoState] = useState<Save>({ kind: "idle" });
  const defs = CHAPTER_SLOTS[c.key];

  const toggle = () =>
    start(async () => {
      const next = !enabled;
      setEnabled(next);
      const res = await setChapterEnabled(c.key, next);
      if (!res.ok) {
        setEnabled(!next);
        toast.error(res.error);
      } else {
        toast.success(next ? `${meta.title} is on the homepage` : `${meta.title} is hidden`);
        router.refresh();
      }
    });

  const savePhotos = (next: Record<string, string[]>) => {
    const before = slots;
    setSlots(next);
    setPhotoState({ kind: "saving" });
    start(async () => {
      const res = await saveChapterPhotos(c.key, next);
      if (!res.ok) {
        setSlots(before);
        setPhotoState({ kind: "error", message: res.error });
        toast.error(res.error);
      } else {
        setPhotoState({ kind: "saved", at: new Date().toISOString() });
        router.refresh();
      }
    });
  };

  return (
    <section aria-labelledby={`ch-${c.key}`} className={cx("grid gap-8 py-10 lg:grid-cols-[18rem_1fr]", !enabled && "opacity-70")}>
      <div className="flex flex-col gap-3">
        <p className="label tabular text-muted">{meta.number}</p>
        <h2 id={`ch-${c.key}`} className="display text-3xl">
          {meta.title}
        </h2>
        <p className="text-small text-muted">{meta.about}</p>
        {c.key !== "FOOTER" ? (
          <label className="mt-2 flex cursor-pointer items-center gap-3">
            <input type="checkbox" role="switch" checked={enabled} disabled={busy} onChange={toggle} className="size-4 accent-[var(--uns-accent)]" />
            <span className="label">{enabled ? "Shown" : "Hidden"}</span>
          </label>
        ) : null}
        {c.hasDraft ? <span className="label text-accent">Draft</span> : null}
        <SaveState state={photoState.kind === "saving" || (photoState.at ?? "") > (copy.state.at ?? "") ? photoState : copy.state} />
      </div>

      <div className="flex max-w-3xl flex-col gap-10">
        <ChapterCopy chapter={c.key} value={copy.value} errors={copy.errors} onChange={copy.set} />

        {defs ? <PhotoSlots defs={defs} value={slots} library={data.library} fallbackNote={FALLBACK[c.key] ?? "Empty."} onChange={savePhotos} /> : null}

        {c.key === "FLOOR_PLAN" ? <FeaturedPlan data={data} /> : null}

        {c.key === "GUEST_WORDS" ? (
          <p className="text-small text-muted">
            Reviews are managed under{" "}
            <Link href="/admin/reviews" className="text-text underline underline-offset-4 hover:text-accent">
              Reviews
            </Link>
            . This chapter stays hidden until at least one is published.
          </p>
        ) : null}
      </div>
    </section>
  );
}

function FeaturedPlan({ data }: { data: HomepageEditorData }) {
  const router = useRouter();
  const [value, setValue] = useState(data.featuredUnitId ?? "");
  const [busy, start] = useTransition();
  if (!data.floorPlanUnits.length)
    return <p className="text-small text-muted">No residence has a floor plan yet. Upload one on a residence&rsquo;s Floor plan tab; until then this chapter is hidden.</p>;
  return (
    <Select
      id="featured-plan"
      label="Featured residence"
      value={value}
      disabled={busy}
      hint="Applies straight away. Only a published residence's plan appears on the live page."
      options={[{ value: "", label: "None (hide the chapter)" }, ...data.floorPlanUnits.map((u) => ({ value: u.id, label: u.published ? u.name : `${u.name} (not published)` }))]}
      onChange={(e) => {
        const next = e.target.value;
        const before = value;
        setValue(next);
        start(async () => {
          const res = await setFeaturedFloorPlan(next || null);
          if (!res.ok) {
            setValue(before);
            toast.error(res.error);
          } else {
            toast.success("Featured floor plan updated");
            router.refresh();
          }
        });
      }}
    />
  );
}

/** Autosave a chapter's copy as a draft ~700ms after the last change. */
function useChapterDraft(key: ChapterKey, initial: ChapterContent<ChapterKey>) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<Save>({ kind: "idle" });
  const latest = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(async () => {
    timer.current = null;
    setState({ kind: "saving" });
    const res = await saveChapterDraft(key, latest.current);
    if (res.ok) {
      setErrors({});
      setState({ kind: "saved", at: new Date().toISOString() });
      router.refresh();
    } else {
      setErrors(res.fieldErrors ?? {});
      setState({ kind: "error", message: res.error });
    }
  }, [key, router]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const set = useCallback(
    (next: ChapterContent<ChapterKey>) => {
      latest.current = next;
      setValue(next);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush],
  );

  return { value, errors, state, set };
}
