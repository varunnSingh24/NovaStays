"use client";

import { UNIT_TYPES, UNIT_TYPE_LABEL, slugify, type UnitFields } from "@/features/units/editable";
import { NumberInput, SaveState, Select, TextArea, TextInput } from "@/ui/admin-kit";
import { Button, Hairline } from "@/ui/primitives";
import { StoryEditor } from "../story-editor";
import { useDraftForm } from "../use-draft-form";

type Keys =
  | "name" | "slug" | "type" | "tagline" | "story" | "maxGuests" | "baseGuests" | "bedrooms" | "beds" | "bathrooms"
  | "areaSqft" | "floor" | "view" | "signatureFeature" | "specs";

const CONFIRMABLE = [
  ["type", "Type"], ["maxGuests", "Max guests"], ["bedrooms", "Bedrooms"], ["beds", "Beds"], ["bathrooms", "Bathrooms"],
] as const;

export function BasicsForm({
  unitId,
  initial,
  liveSlug,
  neverPublished,
  placeholders,
}: {
  unitId: string;
  initial: Pick<UnitFields, Keys>;
  liveSlug: string;
  neverPublished: boolean;
  placeholders: string[];
}) {
  const { values: v, set, touch, errors, state } = useDraftForm(unitId, initial);
  const unconfirmed = CONFIRMABLE.filter(([k]) => placeholders.includes(k));
  const int = (f: "maxGuests" | "baseGuests" | "bedrooms" | "beds", min: number) => (n: number | null) => set(f, Math.max(min, Math.round(n ?? min)));

  return (
    <form className="grid max-w-5xl grid-cols-1 gap-x-12 gap-y-10 md:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
      <div className="flex items-center justify-between md:col-span-2">
        <p className="text-small text-muted">Edits save as a draft automatically. Nothing changes on the site until you publish.</p>
        <SaveState state={state} />
      </div>

      {unconfirmed.length ? (
        <div className="flex flex-col gap-4 border-l border-accent pl-5 md:col-span-2">
          <p className="text-muted">
            These are placeholder values from setup:{" "}
            <span className="text-text">
              {unconfirmed.map(([k, label]) => `${label} ${k === "type" ? UNIT_TYPE_LABEL[v.type] : v[k]}`).join(" · ")}
            </span>
            . Edit any that are wrong below, or confirm them as they are.
          </p>
          <Button type="button" variant="line" className="self-start" onClick={() => touch(unconfirmed.map(([k]) => k))}>
            They&apos;re right
          </Button>
        </div>
      ) : null}

      <TextInput
        label="Name"
        value={v.name}
        error={errors.name}
        onChange={(e) => {
          const name = e.target.value;
          set("name", name);
          // Until first publish, the address follows the name unless it's been edited by hand.
          if (neverPublished && v.slug === slugify(v.name)) set("slug", slugify(name));
        }}
      />
      <TextInput
        label="Web address"
        value={v.slug}
        error={errors.slug}
        hint={v.slug !== liveSlug ? `Was /residences/${liveSlug}. The old address will redirect here.` : `/residences/${v.slug}`}
        onChange={(e) => set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
      />
      <Select
        label="Type"
        value={v.type}
        onChange={(e) => set("type", e.target.value as UnitFields["type"])}
        options={UNIT_TYPES.map((t) => ({ value: t, label: UNIT_TYPE_LABEL[t] }))}
      />
      <TextInput label="Tagline" value={v.tagline ?? ""} error={errors.tagline} maxLength={160} hint="One quiet line. Shown under the name." onChange={(e) => set("tagline", e.target.value)} />

      <Hairline className="md:col-span-2" />

      <div className="grid grid-cols-2 gap-8 md:col-span-2 md:grid-cols-4">
        <NumberInput label="Max guests" min={1} max={20} value={v.maxGuests} onValue={int("maxGuests", 1)} error={errors.maxGuests} />
        <NumberInput label="Guests in base rate" min={1} max={20} value={v.baseGuests} onValue={int("baseGuests", 1)} error={errors.baseGuests} hint="Extra-guest fee applies above this." />
        <NumberInput label="Bedrooms" min={0} max={10} value={v.bedrooms} onValue={int("bedrooms", 0)} error={errors.bedrooms} />
        <NumberInput label="Beds" min={1} max={20} value={v.beds} onValue={int("beds", 1)} error={errors.beds} />
        <NumberInput label="Bathrooms" min={0} max={10} step={0.5} value={v.bathrooms} onValue={(n) => set("bathrooms", n ?? 1)} error={errors.bathrooms} />
        <NumberInput label="Area (sq ft)" min={100} value={v.areaSqft} onValue={(n) => set("areaSqft", n == null ? null : Math.round(n))} error={errors.areaSqft} />
        <TextInput label="Floor" value={v.floor ?? ""} placeholder="e.g. 14th" onChange={(e) => set("floor", e.target.value)} />
        <TextInput label="View" value={v.view ?? ""} placeholder="e.g. City skyline" onChange={(e) => set("view", e.target.value)} />
      </div>

      <TextArea
        className="md:col-span-2"
        label="Signature feature"
        value={v.signatureFeature ?? ""}
        maxLength={160}
        rows={2}
        hint="The one thing guests remember."
        onChange={(e) => set("signatureFeature", e.target.value)}
      />

      <div className="md:col-span-2">
        <StoryEditor label="Story" value={v.story as never} onChange={(doc) => set("story", doc as UnitFields["story"])} />
      </div>

      <fieldset className="flex flex-col gap-5 md:col-span-2">
        <legend className="label mb-2 text-muted">Detail facts · shown in “The Details” with a count-up</legend>
        {v.specs.map((s, i) => (
          <div key={i} className="grid grid-cols-[1fr_7rem_5rem_auto] items-end gap-4">
            <TextInput label="Label" id={`spec-l-${i}`} value={s.label} placeholder="Thread count" error={errors[`specs.${i}.label`]}
              onChange={(e) => set("specs", v.specs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <NumberInput label="Value" id={`spec-v-${i}`} value={s.value} onValue={(n) => set("specs", v.specs.map((x, j) => (j === i ? { ...x, value: n ?? 0 } : x)))} />
            <TextInput label="Unit" id={`spec-u-${i}`} value={s.unit ?? ""} placeholder="ft" onChange={(e) => set("specs", v.specs.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)))} />
            <Button type="button" variant="quiet" aria-label={`Remove ${s.label || "fact"}`} onClick={() => set("specs", v.specs.filter((_, j) => j !== i))}>
              Remove
            </Button>
          </div>
        ))}
        {v.specs.length < 12 ? (
          <Button type="button" variant="quiet" className="self-start" onClick={() => set("specs", [...v.specs, { label: "", value: 0, unit: null }])}>
            + Add a fact
          </Button>
        ) : null}
      </fieldset>
    </form>
  );
}
