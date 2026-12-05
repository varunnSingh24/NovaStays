import type { ComponentPropsWithoutRef, ReactNode } from "react";

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

/** 1px divider. `tone="bone"` for use on bone sections. */
export function Hairline({ tone = "ink", className }: { tone?: "ink" | "bone" | "brass"; className?: string }) {
  const bg = tone === "brass" ? "bg-brass" : tone === "bone" ? "bg-bone-line" : "bg-ink-line";
  return <hr aria-hidden className={cx("h-px border-0", bg, className)} />;
}

/** "01 — The Arrival" */
/** "02 —— The Collection". Pass as="h2" when it's the section's title. */
export function SectionLabel({ index, children, className, as: Tag = "p", id }: { index: number; children: ReactNode; className?: string; as?: "p" | "h2"; id?: string }) {
  return (
    <Tag id={id} className={cx("label tabular flex items-baseline gap-3 text-stone", className)}>
      <span className="text-bone">{String(index).padStart(2, "0")}</span>
      <span aria-hidden className="inline-block h-px w-8 translate-y-[-0.3em] bg-stone/60" />
      <span>{children}</span>
    </Tag>
  );
}

type ButtonProps = ComponentPropsWithoutRef<"button"> & { variant?: "brass" | "line" | "quiet" };

/**
 * The brass variant is the one CTA per view. Everything else is "line" or "quiet".
 */
export function Button({ variant = "line", className, children, ...rest }: ButtonProps) {
  const styles = {
    brass:
      "bg-brass text-ink hover:bg-bone disabled:bg-brass/40",
    line: "border border-bone/30 text-bone hover:border-bone disabled:opacity-40",
    quiet: "text-stone hover:text-bone underline-offset-[6px] hover:underline disabled:opacity-40",
  }[variant];
  return (
    <button
      {...rest}
      className={cx(
        "label inline-flex min-h-12 items-center justify-center gap-3 px-7 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-quiet)] disabled:cursor-not-allowed",
        variant === "quiet" && "min-h-0 px-0",
        styles,
        className,
      )}
    >
      {children}
    </button>
  );
}

type FieldProps = ComponentPropsWithoutRef<"input"> & { label: string; hint?: string; error?: string };

/** Underline-only input. Label always visible (never placeholder-as-label). */
export function Field({ label, hint, error, id, className, ...rest }: FieldProps) {
  const fieldId = id ?? `f-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const describedBy = error ? `${fieldId}-err` : hint ? `${fieldId}-hint` : undefined;
  return (
    <div className={cx("flex flex-col gap-2", className)}>
      <label htmlFor={fieldId} className="label text-stone">
        {label}
      </label>
      <input
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
        className={cx(
          "w-full border-0 border-b bg-transparent pb-3 text-body-lg text-bone outline-none transition-colors placeholder:text-stone/50 focus:border-brass",
          error ? "border-danger" : "border-bone/25",
        )}
      />
      {error ? (
        <p id={`${fieldId}-err`} role="alert" className="text-small text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${fieldId}-hint`} className="text-small text-stone">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The logo: text only. "Maison" is spaced serif capitals with STAYS between
 * brass rules (a hotel's door plate); "Editorial" is Urban, italic Nova and a
 * brass rule. Switch the house style in one place: LOGO_STYLE.
 * `rule="current"` draws the rules in the text colour, for places where brass
 * would clash (the header blends over photos).
 */
export const LOGO_STYLE: "maison" | "editorial" = "maison";

export function Wordmark({ className, size = "md", rule = "brass", style = LOGO_STYLE }: { className?: string; size?: "sm" | "md" | "lg"; rule?: "brass" | "current"; style?: "maison" | "editorial" }) {
  const ruleColour = rule === "brass" ? "bg-brass" : "bg-current opacity-60";
  if (style === "editorial") {
    const name = { sm: "text-[1.6rem]", md: "text-4xl", lg: "text-display-lg" }[size];
    return (
      <span role="img" className={cx("inline-flex items-center gap-3", className)} aria-label="Urban Nova Stays">
        <span aria-hidden className={cx("display leading-none tracking-[-0.02em]", name)}>
          Urban <em>Nova</em>
        </span>
        <span aria-hidden className={cx("w-px self-stretch", ruleColour)} />
        <span aria-hidden className="label text-[0.625rem] tracking-[0.45em]">
          Stays
        </span>
      </span>
    );
  }
  const name = { sm: "text-[1.05rem] tracking-[0.3em]", md: "text-[1.6rem] tracking-[0.3em]", lg: "text-[clamp(2.25rem,5vw,3.5rem)] tracking-[0.28em]" }[size];
  const sub = { sm: "mt-1 gap-2 text-[0.5rem]", md: "mt-1.5 gap-3 text-[0.5625rem]", lg: "mt-3 gap-4 text-[0.6875rem]" }[size];
  const bar = { sm: "w-4", md: "w-6", lg: "w-12" }[size];
  return (
    <span role="img" className={cx("inline-flex flex-col items-center", className)} aria-label="Urban Nova Stays">
      {/* Letter-spacing adds space after the last letter too: the negative margin re-centres it. */}
      <span aria-hidden className={cx("display mr-[-0.3em] leading-none uppercase", name)}>
        Urban Nova
      </span>
      <span aria-hidden className={cx("flex items-center font-medium tracking-[0.5em] uppercase", sub)}>
        <span className={cx("h-px", bar, ruleColour)} />
        <span className="mr-[-0.5em]">Stays</span>
        <span className={cx("h-px", bar, ruleColour)} />
      </span>
    </span>
  );
}
