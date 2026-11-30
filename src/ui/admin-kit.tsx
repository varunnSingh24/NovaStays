"use client";

import { useEffect, useRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Toaster as SonnerToaster } from "sonner";
import { cx } from "./primitives";

/** Toasts: bottom-centre on phones, bottom-right on desktop. Every admin action confirms with one. */
export function Toaster() {
  return (
    <SonnerToaster
      position="bottom-right"
      theme="dark"
      duration={5000}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-[min(92vw,24rem)] items-center gap-4 border border-ink-line bg-ink-soft px-5 py-4 text-small text-bone shadow-[0_20px_60px_-20px_rgba(0,0,0,.8)]",
          title: "font-medium",
          description: "text-stone",
          actionButton: "label ml-auto shrink-0 text-brass hover:text-bone",
          error: "border-danger/60",
        },
      }}
    />
  );
}

const STATUS_STYLE: Record<string, string> = {
  DRAFT: "border-stone/40 text-stone",
  PUBLISHED: "border-ok/60 text-ok",
  HIDDEN: "border-brass/60 text-brass",
  ARCHIVED: "border-stone/30 text-stone/60",
  TRASH: "border-danger/60 text-danger",
};
const STATUS_LABEL: Record<string, string> = { DRAFT: "Draft", PUBLISHED: "Published", HIDDEN: "Hidden", ARCHIVED: "Archived", TRASH: "In Trash" };

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={cx("label inline-flex items-center border px-2 py-0.5 text-[0.625rem]", STATUS_STYLE[status])}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

const control =
  "w-full border-0 border-b border-bone/25 bg-transparent pb-2.5 text-bone outline-none transition-colors placeholder:text-stone/50 focus:border-brass";

type Labelled = { label: string; hint?: string; error?: string; className?: string };

function Frame({ id, label, hint, error, className, children }: Labelled & { id: string; children: ReactNode }) {
  return (
    <div className={cx("flex flex-col gap-2", className)}>
      <label htmlFor={id} className="label text-stone">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-small text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-small text-stone/80">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const idFor = (label: string, id?: string) => id ?? `f-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

export function TextInput({ label, hint, error, className, id, ...rest }: Labelled & ComponentPropsWithoutRef<"input">) {
  const fid = idFor(label, id);
  return (
    <Frame id={fid} label={label} hint={hint} error={error} className={className}>
      <input id={fid} aria-invalid={error ? true : undefined} aria-describedby={error ? `${fid}-err` : hint ? `${fid}-hint` : undefined} {...rest} className={cx(control, error && "border-danger")} />
    </Frame>
  );
}

export function TextArea({ label, hint, error, className, id, ...rest }: Labelled & ComponentPropsWithoutRef<"textarea">) {
  const fid = idFor(label, id);
  return (
    <Frame id={fid} label={label} hint={hint} error={error} className={className}>
      <textarea id={fid} rows={3} aria-invalid={error ? true : undefined} {...rest} className={cx(control, "resize-y leading-relaxed", error && "border-danger")} />
    </Frame>
  );
}

export function Select({
  label,
  hint,
  error,
  className,
  id,
  options,
  ...rest
}: Labelled & ComponentPropsWithoutRef<"select"> & { options: { value: string; label: string }[] }) {
  const fid = idFor(label, id);
  return (
    <Frame id={fid} label={label} hint={hint} error={error} className={className}>
      <select id={fid} {...rest} className={cx(control, "appearance-none bg-ink [&>option]:bg-ink-soft")}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Frame>
  );
}

/** Number input that reports `null` when empty instead of 0 or NaN. */
export function NumberInput({
  label,
  hint,
  error,
  className,
  id,
  value,
  onValue,
  step = 1,
  ...rest
}: Labelled & Omit<ComponentPropsWithoutRef<"input">, "value" | "onChange"> & { value: number | null; onValue: (v: number | null) => void }) {
  const fid = idFor(label, id);
  return (
    <Frame id={fid} label={label} hint={hint} error={error} className={className}>
      <input
        id={fid}
        type="number"
        inputMode={Number(step) % 1 === 0 ? "numeric" : "decimal"}
        step={step}
        value={value ?? ""}
        onChange={(e) => onValue(e.target.value === "" ? null : Number(e.target.value))}
        aria-invalid={error ? true : undefined}
        {...rest}
        className={cx(control, "tabular", error && "border-danger")}
      />
    </Frame>
  );
}

/** Modal built on <dialog>: focus trap, Esc to close and inert background come from the browser. */
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="dialog-title"
      className="m-auto w-[min(92vw,34rem)] border border-ink-line bg-ink-soft p-0 text-bone backdrop:bg-ink/80 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex flex-col gap-6 p-7">
        <h2 id="dialog-title" className="display text-3xl">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}

/** "Saved 12:04" / "Saving…" / error, for autosaving forms. */
export function SaveState({ state }: { state: { kind: "idle" | "saving" | "saved" | "error"; at?: string; message?: string } }) {
  if (state.kind === "idle") return null;
  return (
    <p role="status" aria-live="polite" className={cx("label tabular", state.kind === "error" ? "text-danger" : "text-stone")}>
      {state.kind === "saving"
        ? "Saving draft…"
        : state.kind === "saved"
          ? `Draft saved ${new Date(state.at!).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`
          : state.message}
    </p>
  );
}
