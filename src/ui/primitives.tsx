import type { CSSProperties, ComponentPropsWithoutRef, ReactNode } from "react";

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

/** 1px divider. `tone="text"` on raised (card) surfaces, `tone="accent"` for an accent rule. */
export function Hairline({ tone = "base", className }: { tone?: "base" | "text" | "accent"; className?: string }) {
  const bg = tone === "accent" ? "bg-accent" : tone === "text" ? "bg-text-line" : "bg-base-line";
  return <hr aria-hidden className={cx("h-px border-0", bg, className)} />;
}

/**
 * "02 —— The Collection". Pass as="h2" when it's the section's title.
 * The data-sl marks let homepage chapters animate it in (core/entrances).
 */
export function SectionLabel({ index, children, className, as: Tag = "p", id }: { index: number; children: ReactNode; className?: string; as?: "p" | "h2"; id?: string }) {
  return (
    <Tag id={id} data-sl className={cx("label tabular flex items-baseline gap-3 text-muted", className)}>
      <span data-sl-n className="inline-block text-text">{String(index).padStart(2, "0")}</span>
      <span aria-hidden data-sl-rule className="inline-block h-px w-8 translate-y-[-0.3em] bg-muted/60" />
      <span data-sl-t className="inline-block">{children}</span>
    </Tag>
  );
}

/** A title that rises from behind a mask as it scrolls in (core/entrances). Plain text without motion. */
export function Rise({ children }: { children: ReactNode }) {
  return (
    <span className="block overflow-hidden pb-[0.08em]">
      <span data-rise className="block">
        {children}
      </span>
    </span>
  );
}

type ButtonProps = ComponentPropsWithoutRef<"button"> & { variant?: "accent" | "line" | "quiet" };

/**
 * The accent variant is the one CTA per view. Everything else is "line" or "quiet".
 */
export function Button({ variant = "line", className, children, ...rest }: ButtonProps) {
  const styles = {
    accent: "bg-accent text-base-raised hover:bg-accent-deep active:bg-accent-deep disabled:bg-accent/40",
    line: "border border-text/30 text-text hover:border-text disabled:opacity-40",
    quiet: "text-muted hover:text-text underline-offset-[6px] hover:underline disabled:opacity-40",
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
      <label htmlFor={fieldId} className="label text-muted">
        {label}
      </label>
      <input
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
        className={cx(
          "w-full border-0 border-b bg-transparent pb-3 text-body-lg text-text outline-none transition-colors placeholder:text-muted/50 focus:border-accent",
          error ? "border-danger" : "border-text/25",
        )}
      />
      {error ? (
        <p id={`${fieldId}-err`} role="alert" className="text-small text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${fieldId}-hint`} className="text-small text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The logo (text only): URBAN NOVA in spaced Instrument Serif capitals, STAYS
 * underneath between two accent rules. `rule="current"` draws the rules in the
 * text colour, for the header, which blends over photos.
 */
export function Wordmark({ className, size = "md", rule = "accent" }: { className?: string; size?: "sm" | "md" | "lg"; rule?: "accent" | "current" }) {
  const ruleColour = rule === "accent" ? "bg-accent" : "bg-current opacity-60";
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

/** Stagger step for the CSS entrances in globals.css (.m-enter, .m-photo): about 60 ms each. */
export function stagger(i: number): CSSProperties {
  return { "--i": i } as CSSProperties;
}
