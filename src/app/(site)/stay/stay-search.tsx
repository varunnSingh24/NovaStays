"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/ui/primitives";
import { GuestStepper, RangeCalendar, type Range } from "@/ui/range-calendar";

export function StaySearch({ guests: initialGuests, initial }: { guests: number; initial?: { from: string; to: string } }) {
  const router = useRouter();
  const [range, setRange] = useState<Range>(initial ? { from: initial.from, to: initial.to } : { from: null, to: null });
  const [guests, setGuests] = useState(initialGuests);
  return (
    <form
      className="flex flex-col gap-8 border border-base-line bg-base-raised p-6 md:p-8"
      onSubmit={(e) => {
        e.preventDefault();
        if (range.from && range.to) router.push(`/stay?from=${range.from}&to=${range.to}&guests=${guests}`);
      }}
    >
      <RangeCalendar value={range} onChange={setRange} />
      <div className="flex flex-wrap items-center justify-between gap-6 border-t border-base-line pt-6">
        <GuestStepper value={guests} onChange={setGuests} max={20} />
        <Button type="submit" variant="accent" disabled={!range.from || !range.to}>
          See what&apos;s free
        </Button>
      </div>
    </form>
  );
}
