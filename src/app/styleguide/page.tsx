import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button, Field, Hairline, SectionLabel, Wordmark } from "@/ui/primitives";

export const metadata: Metadata = { title: "Style", robots: { index: false, follow: false } };

const palette = [
  { name: "Ink", token: "ink", hex: "#0E0D0B", use: "Ground. Every page starts here." },
  { name: "Ink soft", token: "ink-soft", hex: "#171512", use: "Raised surfaces: sheets, cards, admin panels." },
  { name: "Bone", token: "bone", hex: "#EDE8DF", use: "Text on ink. Inverted editorial sections." },
  { name: "Stone", token: "stone", hex: "#A39E93", use: "Secondary text, captions, labels." },
  { name: "Brass", token: "brass", hex: "#B89B6A", use: "Sparingly: hairlines, focus, the one CTA." },
];

const scale = [
  { token: "text-display-hero", label: "Display hero · 15vw", sample: "Residence" },
  { token: "text-display-xl", label: "Display XL · 9vw", sample: "The Collection" },
  { token: "text-display-lg", label: "Display L · 6vw", sample: "A Day at Urban Nova" },
  { token: "text-display-md", label: "Display M · 3.6vw", sample: "Coffee on the balcony before the city wakes." },
];

export default function StyleguidePage() {
  if (process.env.NODE_ENV === "production" && process.env.SHOW_STYLEGUIDE !== "1") notFound();

  return (
    <main className="pb-[var(--spacing-section)]">
      <header className="grid-12 items-end gap-y-10 py-[var(--spacing-margin)]">
        <div className="col-span-12 flex items-baseline justify-between">
          <Wordmark size="sm" />
          <p className="label text-stone">Design system · v1</p>
        </div>
        <h1 className="display col-span-12 text-display-xl md:col-span-9">
          Hushed, tactile,
          <br />
          <em className="text-stone">expensive.</em>
        </h1>
      </header>

      {/* 01 — Palette */}
      <section className="grid-12 gap-y-10 pt-[var(--spacing-section)]" aria-labelledby="palette">
        <SectionLabel index={1} className="col-span-12">
          <span id="palette">Palette</span>
        </SectionLabel>
        <ul className="col-span-12 grid grid-cols-2 gap-[var(--spacing-gutter)] md:grid-cols-5">
          {palette.map((c) => (
            <li key={c.token} className="flex flex-col gap-4">
              <div
                className="aspect-[3/4] w-full border border-ink-line"
                style={{ background: `var(--color-${c.token})` }}
              />
              <div className="flex flex-col gap-1">
                <p className="display text-2xl">{c.name}</p>
                <p className="label tabular text-stone">{c.hex}</p>
                <p className="text-small text-stone">{c.use}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* 02 — Type */}
      <section className="grid-12 gap-y-12 pt-[var(--spacing-section)]" aria-labelledby="type">
        <SectionLabel index={2} className="col-span-12">
          <span id="type">Typography</span>
        </SectionLabel>
        {scale.map((s) => (
          <div key={s.token} className="col-span-12 flex flex-col gap-3">
            <p className="label text-stone">{s.label}</p>
            <p className={`display ${s.token}`}>{s.sample}</p>
            <Hairline />
          </div>
        ))}
        <div className="col-span-12 grid grid-cols-1 gap-10 md:col-span-10 md:col-start-3 md:grid-cols-2">
          <div className="flex flex-col gap-3">
            <p className="label text-stone">Body L · Geist 19/31</p>
            <p className="prose-body text-body-lg">
              Each residence is kept the way a private home is kept. Linen pressed the morning you arrive, the
              kitchen stocked to your note, the lights low when you open the door.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            <p className="label text-stone">Body · Geist 16/27</p>
            <p className="prose-body text-stone">
              Placeholder copy for the type specimen only. Real copy comes from the admin panel. Tight tracking on
              display, generous leading on body, and numbers in tabular figures: <span className="tabular text-bone">₹18,500 · 07 / 24 · 14:00</span>
            </p>
          </div>
        </div>
      </section>

      {/* 03 — Grid */}
      <section className="pt-[var(--spacing-section)]" aria-labelledby="grid">
        <div className="grid-12 gap-y-10">
          <SectionLabel index={3} className="col-span-12">
            <span id="grid">Grid · 12 columns, asymmetric</span>
          </SectionLabel>
        </div>
        <div className="grid-12 mt-10" aria-hidden>
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="label tabular flex h-40 items-end justify-center bg-brass/10 pb-3 text-stone">
              {i + 1}
            </div>
          ))}
        </div>
        <div className="grid-12 mt-[var(--spacing-gutter)] gap-y-[var(--spacing-gutter)]" aria-hidden>
          <div className="col-span-12 h-24 border border-ink-line md:col-span-7" />
          <div className="col-span-12 h-24 border border-ink-line md:col-span-4 md:col-start-9 md:mt-16" />
          <div className="col-span-8 h-24 border border-ink-line md:col-span-5 md:col-start-2" />
        </div>
      </section>

      {/* 04 — Controls */}
      <section className="grid-12 gap-y-12 pt-[var(--spacing-section)]" aria-labelledby="controls">
        <SectionLabel index={4} className="col-span-12">
          <span id="controls">Controls</span>
        </SectionLabel>
        <div className="col-span-12 flex flex-wrap items-center gap-8">
          <Button variant="brass">Reserve</Button>
          <Button variant="line">Check availability</Button>
          <Button variant="quiet">View residence</Button>
          <Button variant="line" disabled>
            Unavailable
          </Button>
        </div>
        <form className="col-span-12 grid grid-cols-1 gap-10 md:col-span-6">
          <Field label="Email" type="email" placeholder="you@example.com" hint="We send a six-digit code." />
          <Field label="Code" inputMode="numeric" defaultValue="12345" error="That code has expired. Request a new one." />
        </form>
      </section>

      {/* 05 — Lines and labels */}
      <section className="grid-12 gap-y-10 pt-[var(--spacing-section)]" aria-labelledby="lines">
        <SectionLabel index={5} className="col-span-12">
          <span id="lines">Hairlines &amp; section numbers</span>
        </SectionLabel>
        <div className="col-span-12 flex flex-col gap-8 md:col-span-8">
          <Hairline />
          <Hairline tone="brass" />
          <SectionLabel index={1}>The Arrival</SectionLabel>
          <SectionLabel index={3}>The Collection</SectionLabel>
          <p className="label tabular text-stone">4 guests · 2 beds · 2 baths · 1,180 sq ft · City view</p>
        </div>
      </section>

      {/* 06 — Inverted */}
      <section className="mt-[var(--spacing-section)] bg-bone py-[var(--spacing-section)] text-ink" aria-labelledby="bone">
        <div className="grid-12 gap-y-8">
          <p className="label col-span-12 text-ink/60" id="bone">
            06 — Bone section
          </p>
          <p className="display col-span-12 text-display-lg md:col-span-8">
            Quiet confidence. Minimal words. Never salesy.
          </p>
          <Hairline tone="bone" className="col-span-12" />
        </div>
      </section>
    </main>
  );
}
