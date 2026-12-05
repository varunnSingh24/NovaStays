"use client";

import type { ComponentPropsWithoutRef, ReactNode } from "react";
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
            "flex w-[min(92vw,24rem)] items-center gap-4 border border-base-line bg-base-raised px-5 py-4 text-small text-text shadow-[0_20px_60px_-20px_color-mix(in_oklab,var(--uns-text)_30%,transparent)]",
          title: "font-medium",
          description: "text-muted",
          actionButton: "label ml-auto shrink-0 text-accent hover:text-text",
          error: "border-danger/60",
        },
      }}
    />
  );
}

const STATUS_STYLE: Record<string, string> = {
  DRAFT: "border-muted/40 text-muted",
  PUBLISHED: "border-ok/60 text-ok",
  HIDDEN: "border-accent/60 text-accent",
  ARCHIVED: "border-muted/30 text-muted/60",
  TRASH: "border-danger/60 text-danger",
  HELD: "border-muted/40 text-muted",
  CONFIRMED: "border-ok/60 text-ok",
  CHECKED_IN: "border-accent/70 text-accent",
  COMPLETED: "border-muted/40 text-text",
  EXPIRED: "border-muted/30 text-muted",
  CANCELLED: "border-danger/60 text-danger",
  REFUNDED: "border-danger/40 text-danger/90",
  PENDING: "border-accent/60 text-accent",
  PROCESSED: "border-ok/60 text-ok",
  FAILED: "border-danger/60 text-danger",
  QUEUED: "border-muted/40 text-muted",
  SENT: "border-ok/60 text-ok",
  SKIPPED: "border-muted/30 text-muted",
  CAPTURED: "border-ok/60 text-ok",
  CREATED: "border-muted/40 text-muted",
  AUTHORIZED: "border-accent/60 text-accent",
  PARTIALLY_REFUNDED: "border-danger/40 text-danger/90",
};
const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft", PUBLISHED: "Published", HIDDEN: "Hidden", ARCHIVED: "Archived", TRASH: "In Trash",
  HELD: "Held", CONFIRMED: "Confirmed", CHECKED_IN: "Checked in", COMPLETED: "Completed", EXPIRED: "Expired", CANCELLED: "Cancelled", REFUNDED: "Refunded",
  PENDING: "Pending", PROCESSED: "Processed", FAILED: "Failed", QUEUED: "Queued", SENT: "Sent", SKIPPED: "Skipped",
  CAPTURED: "Paid", CREATED: "Started", AUTHORIZED: "Authorised", PARTIALLY_REFUNDED: "Part refunded",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={cx("label inline-flex items-center border px-2 py-0.5 text-[0.625rem]", STATUS_STYLE[status])}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

const control =
  "w-full border-0 border-b border-text/25 bg-transparent pb-2.5 text-text outline-none transition-colors placeholder:text-muted/50 focus:border-accent";

type Labelled = { label: string; hint?: string; error?: string; className?: string };

function Frame({ id, label, hint, error, className, children }: Labelled & { id: string; children: ReactNode }) {
  return (
    <div className={cx("flex flex-col gap-2", className)}>
      <label htmlFor={id} className="label text-muted">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-small text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-small text-muted/80">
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
      <select id={fid} {...rest} className={cx(control, "appearance-none bg-base [&>option]:bg-base-raised")}>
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

// The modal lives in its own module so public pages can use it without the admin kit (and its toast library).
export { Dialog } from "./dialog";

/** "Saved 12:04" / "Saving…" / error, for autosaving forms. */
export function SaveState({ state }: { state: { kind: "idle" | "saving" | "saved" | "error"; at?: string; message?: string } }) {
  if (state.kind === "idle") return null;
  return (
    <p role="status" aria-live="polite" className={cx("label tabular", state.kind === "error" ? "text-danger" : "text-muted")}>
      {state.kind === "saving"
        ? "Saving draft…"
        : state.kind === "saved"
          ? `Draft saved ${new Date(state.at!).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`
          : state.message}
    </p>
  );
}
