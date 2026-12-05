"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveLegalPage } from "@/features/legal/actions";
import { TextArea, TextInput } from "@/ui/admin-kit";
import { Button } from "@/ui/primitives";

export function LegalEditor({ slug, initial, reviewedAt, readOnly }: { slug: string; initial: { title: string; body: string }; reviewedAt: string | null; readOnly: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [pending, start] = useTransition();
  const dirty = v.title !== initial.title || v.body !== initial.body;
  const save = (reviewed: boolean) =>
    start(async () => {
      const r = await saveLegalPage(slug, v, reviewed);
      if (r.ok) toast(reviewed ? "Marked reviewed" : "Saved (back to draft until reviewed)");
      else toast.error(r.error);
      router.refresh();
    });
  return (
    <details className="border border-base-line">
      <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-4 p-6">
        <span className="display text-3xl">{initial.title}</span>
        <span className={reviewedAt ? "label text-ok" : "label text-accent"}>
          {reviewedAt ? `Reviewed ${new Date(reviewedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : "Draft"} · /{slug}
        </span>
      </summary>
      <fieldset disabled={readOnly} className="flex flex-col gap-6 border-t border-base-line p-6">
        <TextInput label="Title" id={`lt-${slug}`} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
        <TextArea label="Text" id={`lb-${slug}`} rows={22} className="font-mono text-small" value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} />
        {!readOnly ? (
          <div className="flex flex-wrap gap-6">
            <Button variant="line" disabled={pending || !dirty} onClick={() => save(false)}>
              Save
            </Button>
            <Button variant="accent" disabled={pending} onClick={() => window.confirm("Has your lawyer approved this text? It will be shown without the draft note and offered to search engines.") && save(true)}>
              Save as reviewed by my lawyer
            </Button>
            <a href={`/${slug}`} target="_blank" rel="noreferrer" className="label self-center text-muted hover:text-text">
              View page
            </a>
          </div>
        ) : (
          <p className="text-muted">Only the owner can edit legal pages.</p>
        )}
      </fieldset>
    </details>
  );
}
