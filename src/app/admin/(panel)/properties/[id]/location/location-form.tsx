"use client";

import { useState } from "react";
import { PLACE_CATEGORIES, type UnitFields } from "@/features/units/editable";
import { parseMapLink } from "@/features/units/map-link";
import { NumberInput, SaveState, Select, TextArea, TextInput } from "@/ui/admin-kit";
import { Button, Hairline } from "@/ui/primitives";
import { useDraftForm } from "../use-draft-form";

const CATEGORY_LABEL: Record<(typeof PLACE_CATEGORIES)[number], string> = {
  AIRPORT: "Airport", RAIL: "Railway station", BUSINESS: "Business district", CAFE: "Café", DINING: "Restaurant",
  HOSPITAL: "Hospital", LANDMARK: "Landmark", OTHER: "Other",
};

export function LocationForm({ unitId, initial }: { unitId: string; initial: Pick<UnitFields, "addressLine" | "lat" | "lng" | "places"> }) {
  const { values: v, set, errors, state } = useDraftForm(unitId, initial);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const place = (i: number, patch: Partial<UnitFields["places"][number]>) => set("places", v.places.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  return (
    <form className="flex max-w-4xl flex-col gap-12" onSubmit={(e) => e.preventDefault()}>
      <div className="flex justify-end">
        <SaveState state={state} />
      </div>
      <TextArea label="Address" rows={2} value={v.addressLine ?? ""} error={errors.addressLine} hint="As guests should type it into a map. Sent in the confirmation." onChange={(e) => set("addressLine", e.target.value)} />

      <section className="flex flex-col gap-6" aria-label="Map pin">
        <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-[1fr_auto]">
          <TextInput
            label="Paste a Google Maps link"
            value={link}
            error={linkError ?? undefined}
            hint="Open the building in Google Maps, copy the link from the address bar, paste it here."
            onChange={(e) => setLink(e.target.value)}
          />
          <Button
            type="button"
            variant="line"
            onClick={() => {
              const p = parseMapLink(link);
              if (!p) return setLinkError("No coordinates in that link. Use the long link from the address bar, not a share link.");
              setLinkError(null);
              set("lat", p.lat);
              set("lng", p.lng);
              setLink("");
            }}
          >
            Use this pin
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-8 md:w-2/3">
          <NumberInput label="Latitude" step={0.000001} value={v.lat} error={errors.lat} onValue={(n) => set("lat", n)} />
          <NumberInput label="Longitude" step={0.000001} value={v.lng} error={errors.lng} onValue={(n) => set("lng", n)} />
        </div>
        {v.lat != null && v.lng != null ? (
          <a className="label text-muted hover:text-text" href={`https://www.google.com/maps?q=${v.lat},${v.lng}`} target="_blank" rel="noreferrer">
            Check the pin on Google Maps ↗
          </a>
        ) : null}
      </section>

      <Hairline />

      <fieldset className="flex flex-col gap-6">
        <legend className="label mb-4 text-muted">Nearby · shown with travel times on the property page</legend>
        {v.places.map((p, i) => (
          <div key={i} className="grid grid-cols-2 items-end gap-4 border-b border-base-line pb-6 md:grid-cols-[1.4fr_1fr_6rem_6rem_7rem_7rem_auto]">
            <TextInput label="Place" id={`pl-n-${i}`} value={p.name} placeholder="Kempegowda Airport" error={errors[`places.${i}.name`]} onChange={(e) => place(i, { name: e.target.value })} />
            <Select label="Kind" id={`pl-c-${i}`} value={p.category} options={PLACE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
              onChange={(e) => place(i, { category: e.target.value as (typeof PLACE_CATEGORIES)[number] })} />
            <NumberInput label="Minutes" id={`pl-m-${i}`} min={0} value={p.travelMinutes} onValue={(n) => place(i, { travelMinutes: Math.max(0, Math.round(n ?? 0)) })} />
            <Select label="By" id={`pl-t-${i}`} value={p.travelMode} options={[{ value: "drive", label: "Car" }, { value: "walk", label: "On foot" }]}
              onChange={(e) => place(i, { travelMode: e.target.value as "drive" | "walk" })} />
            <NumberInput label="Lat" id={`pl-la-${i}`} step={0.000001} value={p.lat} onValue={(n) => place(i, { lat: n ?? 0 })} />
            <NumberInput label="Lng" id={`pl-ln-${i}`} step={0.000001} value={p.lng} onValue={(n) => place(i, { lng: n ?? 0 })} />
            <Button type="button" variant="quiet" onClick={() => set("places", v.places.filter((_, j) => j !== i))}>
              Remove
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="quiet"
          className="self-start"
          onClick={() => set("places", [...v.places, { name: "", category: "LANDMARK", lat: v.lat ?? 0, lng: v.lng ?? 0, travelMinutes: 10, travelMode: "drive" }])}
        >
          + Add a place
        </Button>
      </fieldset>
    </form>
  );
}
