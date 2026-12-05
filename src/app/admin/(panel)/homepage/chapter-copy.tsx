"use client";

import type { ChapterContent, ChapterKey } from "@/features/homepage/schema";
import { isPlaceholder } from "@/features/homepage/schema";
import { NumberInput, TextArea, TextInput } from "@/ui/admin-kit";
import { Button } from "@/ui/primitives";

type Props<K extends ChapterKey> = {
  value: ChapterContent<K>;
  errors: Record<string, string>;
  onChange: (next: ChapterContent<K>) => void;
};

/** Placeholder copy ("[Noon line]") is hidden on the public page; say so next to the field. */
const needs = (s: string | null | undefined) => (s && isPlaceholder(s) ? "Needs info: hidden on the live page until you replace it." : undefined);

const TIME_LABEL = { DAWN: "Dawn", NOON: "Noon", GOLDEN: "Golden hour", NIGHT: "Night" } as const;

/** The copy fields for one chapter. Only what the chapter actually shows. */
export function ChapterCopy({ chapter, value, errors, onChange }: { chapter: ChapterKey } & Props<ChapterKey>) {
  const v = value as Record<string, unknown>;
  const set = (patch: Record<string, unknown>) => onChange({ ...v, ...patch } as ChapterContent<ChapterKey>);
  const text = (field: string, label: string, opts: { area?: boolean; hint?: string; max?: number } = {}) => {
    const val = (v[field] as string | undefined) ?? "";
    const Comp = opts.area ? TextArea : TextInput;
    return (
      <Comp
        id={`${chapter}-${field}`}
        label={label}
        value={val}
        maxLength={opts.max}
        error={errors[field]}
        hint={needs(val) ?? opts.hint}
        onChange={(e: { target: { value: string } }) => set({ [field]: e.target.value || (field === "title" || field === "line" ? "" : undefined) })}
      />
    );
  };

  switch (chapter) {
    case "PRELOADER":
      return <p className="text-small text-muted">No copy: the wordmark and the photo fragments below.</p>;
    case "ARRIVAL": {
      const lines = (v.headline as string[]) ?? [];
      return (
        <div className="flex flex-col gap-6">
          <LineList id="ARRIVAL-headline" label="Headline lines" lines={lines} max={3} min={1} maxLength={120} errors={errors} errorKey="headline"
            onChange={(headline) => set({ headline })} />
          {text("kicker", "Small line under the headline (optional)", { max: 120 })}
        </div>
      );
    }
    case "MANIFESTO":
      return (
        <LineList id="MANIFESTO-lines" label="Lines" lines={(v.lines as string[]) ?? []} max={4} min={0} maxLength={160} errors={errors} errorKey="lines"
          hint="Three short lines work best. Leave empty to hide the chapter." onChange={(lines) => set({ lines })} />
      );
    case "DAY": {
      const moments = (v.moments as ChapterContent<"DAY">["moments"]) ?? [];
      return (
        <div className="flex flex-col gap-6">
          {text("title", "Title", { max: 120 })}
          {moments.map((m, i) => (
            <div key={m.slot} className="grid gap-4 sm:grid-cols-[8rem_1fr]">
              <TextInput id={`DAY-time-${i}`} label={`${TIME_LABEL[m.slot]} time`} type="time" value={m.time} error={errors[`moments.${i}.time`]}
                onChange={(e) => set({ moments: moments.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)) })} />
              <TextInput id={`DAY-line-${i}`} label={`${TIME_LABEL[m.slot]} line`} value={m.line} maxLength={120} error={errors[`moments.${i}.line`]}
                hint={needs(m.line) ?? (m.line ? undefined : "Optional. The photo carries it on its own.")}
                onChange={(e) => set({ moments: moments.map((x, j) => (j === i ? { ...x, line: e.target.value } : x)) })} />
            </div>
          ))}
        </div>
      );
    }
    case "DETAILS": {
      const facts = (v.facts as NonNullable<ChapterContent<"DETAILS">["facts"]>) ?? [];
      const setFact = (i: number, patch: Partial<(typeof facts)[number]>) => set({ facts: facts.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
      return (
        <div className="flex flex-col gap-6">
          {text("title", "Title", { max: 120 })}
          {text("intro", "Intro (optional)", { area: true, max: 500 })}
          <fieldset className="flex flex-col gap-4">
            <legend className="label mb-2 text-muted">Numbers (optional, up to 6). Only facts you can stand behind.</legend>
            {facts.map((f, i) => (
              <div key={i} className="grid grid-cols-2 items-end gap-4 sm:grid-cols-[1fr_7rem_5rem_5rem_auto]">
                <TextInput id={`DETAILS-fact-label-${i}`} label="Label" value={f.label} maxLength={40} onChange={(e) => setFact(i, { label: e.target.value })} />
                <NumberInput id={`DETAILS-fact-value-${i}`} label="Number" value={f.value} error={errors[`facts.${i}.value`]} onValue={(n) => setFact(i, { value: n ?? 0 })} />
                <TextInput id={`DETAILS-fact-prefix-${i}`} label="Before" value={f.prefix ?? ""} maxLength={12} onChange={(e) => setFact(i, { prefix: e.target.value || undefined })} />
                <TextInput id={`DETAILS-fact-unit-${i}`} label="After" value={f.unit ?? ""} maxLength={12} onChange={(e) => setFact(i, { unit: e.target.value || undefined })} />
                <Button variant="quiet" type="button" onClick={() => set({ facts: facts.filter((_, j) => j !== i) })}>
                  Remove
                </Button>
              </div>
            ))}
            {facts.length < 6 ? (
              <Button variant="quiet" type="button" className="self-start" onClick={() => set({ facts: [...facts, { label: "", value: 0 }] })}>
                Add a number
              </Button>
            ) : null}
          </fieldset>
        </div>
      );
    }
    case "AT_A_GLANCE":
      return (
        <div className="flex flex-col gap-6">
          {text("title", "Title (read by screen readers; the band itself shows only the numbers)", { max: 120 })}
          <p className="text-small text-muted">
            The numbers are counted, not typed: published residences, the most guests any one sleeps, the lowest nightly rate
            (before GST) under Rates, and check-in time from Settings (left out if residences have different times).
          </p>
        </div>
      );
    case "COLLECTION":
      return (
        <div className="flex flex-col gap-6">
          {text("title", "Title", { max: 120 })}
          {text("intro", "Intro (optional)", { area: true, max: 500, hint: "Which residences appear, and in what order, is set under Properties." })}
        </div>
      );
    case "FLOOR_PLAN":
    case "NEIGHBOURHOOD":
      return (
        <div className="flex flex-col gap-6">
          {text("title", "Title", { max: 120 })}
          {text("intro", "Intro (optional)", { area: true, max: 500, hint: chapter === "NEIGHBOURHOOD" ? "The places and distances come from each residence's Location tab." : undefined })}
        </div>
      );
    case "GUEST_WORDS":
      return text("title", "Title", { max: 120 });
    case "RESERVE":
      return text("line", "Invitation line", { max: 140, hint: "Shown above the date picker. Leave empty for just the form." });
    case "FOOTER":
      return text("note", "Short note (optional)", { area: true, max: 500, hint: "Contact details come from Settings." });
  }
}

/** An editable list of short lines (headline, manifesto). */
function LineList({
  id, label, lines, min, max, maxLength, hint, errors, errorKey, onChange,
}: {
  id: string; label: string; lines: string[]; min: number; max: number; maxLength: number; hint?: string;
  errors: Record<string, string>; errorKey: string; onChange: (lines: string[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="label mb-2 text-muted">{label}</legend>
      {hint ? <p className="text-small text-muted">{hint}</p> : null}
      {lines.map((l, i) => (
        <div key={i} className="flex items-end gap-4">
          <TextInput id={`${id}-${i}`} label={`Line ${i + 1}`} value={l} maxLength={maxLength} className="flex-1"
            error={errors[`${errorKey}.${i}`]} hint={needs(l)}
            onChange={(e) => onChange(lines.map((x, j) => (j === i ? e.target.value : x)))} />
          {lines.length > min ? (
            <Button variant="quiet" type="button" aria-label={`Remove line ${i + 1}`} onClick={() => onChange(lines.filter((_, j) => j !== i))}>
              Remove
            </Button>
          ) : null}
        </div>
      ))}
      {errors[errorKey] ? <p className="text-small text-danger">{errors[errorKey]}</p> : null}
      {lines.length < max ? (
        <Button variant="quiet" type="button" className="self-start" onClick={() => onChange([...lines, ""])}>
          Add a line
        </Button>
      ) : null}
    </fieldset>
  );
}
