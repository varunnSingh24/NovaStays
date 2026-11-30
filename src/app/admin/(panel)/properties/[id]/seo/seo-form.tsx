"use client";

import { photoSrc } from "@/features/photos/keys";
import type { UnitFields } from "@/features/units/editable";
import { SaveState, TextArea, TextInput } from "@/ui/admin-kit";
import { cx } from "@/ui/primitives";
import { useDraftForm } from "../use-draft-form";

type Photo = { id: string; variantVersion: number; widths: number[]; altText: string | null; orientation: string | null };

export function SeoForm({
  unitId,
  initial,
  fallbacks,
  photos,
}: {
  unitId: string;
  initial: Pick<UnitFields, "seoTitle" | "seoDescription" | "ogPhotoId">;
  fallbacks: { title: string; description: string; slug: string };
  photos: Photo[];
}) {
  const { values: v, set, errors, state } = useDraftForm(unitId, initial);
  const title = v.seoTitle || fallbacks.title;
  const description = v.seoDescription || fallbacks.description;

  return (
    <form className="grid max-w-6xl grid-cols-1 gap-14 lg:grid-cols-[1fr_24rem]" onSubmit={(e) => e.preventDefault()}>
      <div className="flex flex-col gap-10">
        <div className="flex justify-end">
          <SaveState state={state} />
        </div>
        <TextInput label="Search title" value={v.seoTitle ?? ""} placeholder={fallbacks.title} maxLength={70} error={errors.seoTitle}
          hint={`${(v.seoTitle ?? "").length}/60 recommended · empty uses “${fallbacks.title}”`} onChange={(e) => set("seoTitle", e.target.value)} />
        <TextArea label="Search description" rows={3} value={v.seoDescription ?? ""} placeholder={fallbacks.description} maxLength={170}
          error={errors.seoDescription} hint={`${(v.seoDescription ?? "").length}/155 recommended`} onChange={(e) => set("seoDescription", e.target.value)} />

        <fieldset className="flex flex-col gap-4">
          <legend className="label mb-2 text-stone">Share image · shown when the link is sent on WhatsApp or social media</legend>
          {photos.length === 0 ? <p className="text-stone">Upload photos first. The cover is used until you choose one.</p> : null}
          <div className="grid grid-cols-3 gap-3 md:grid-cols-5">
            {photos.map((p) => (
              <label key={p.id} className={cx("relative cursor-pointer border-2", v.ogPhotoId === p.id ? "border-brass" : "border-transparent")}>
                <input type="radio" name="og" className="sr-only" checked={v.ogPhotoId === p.id} onChange={() => set("ogPhotoId", p.id)} />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoSrc(p, 480)} alt={p.altText ?? "Photo"} className="aspect-[1.91/1] w-full object-cover" loading="lazy" />
              </label>
            ))}
          </div>
          {v.ogPhotoId ? (
            <button type="button" className="label self-start text-stone hover:text-bone" onClick={() => set("ogPhotoId", null)}>
              Use the cover instead
            </button>
          ) : null}
        </fieldset>
      </div>

      <aside aria-label="Search result preview" className="flex flex-col gap-3 self-start border border-ink-line p-5">
        <p className="label text-stone">Google preview</p>
        <p className="truncate text-small text-stone">urbannovastays.com › residences › {fallbacks.slug}</p>
        <p className="line-clamp-2 text-lg text-[#8ab4f8]">{title}</p>
        <p className="line-clamp-3 text-small text-stone">{description || "Add a description so search engines don't pick one for you."}</p>
      </aside>
    </form>
  );
}
