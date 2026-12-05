/** Pure, so it's unit-tested without a database. */

/**
 * The At a glance numbers, counted from the listed residences. A number that
 * isn't the same for every residence (check-in time) is left out, never averaged.
 */
export function glance(units: { name: string; maxGuests: number; fromNightlyPaise: number; checkInTime: string | null }[], defaultCheckIn: string | null) {
  const rates = units.map((u) => u.fromNightlyPaise).filter((p) => p > 0);
  const checkIns = new Set(units.map((u) => u.checkInTime ?? defaultCheckIn));
  return {
    residences: units.length,
    maxGuests: units.length ? Math.max(...units.map((u) => u.maxGuests)) : 0,
    fromNightlyPaise: rates.length ? Math.min(...rates) : null,
    checkIn: checkIns.size === 1 ? ([...checkIns][0] ?? null) : null,
    names: units.map((u) => u.name),
  };
}
