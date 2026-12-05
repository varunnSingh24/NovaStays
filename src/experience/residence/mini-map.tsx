import { placeAround, type LatLng } from "../map-math";

const KIND: Record<string, string> = {
  AIRPORT: "Airport", RAIL: "Station", BUSINESS: "Business district", CAFE: "Café", DINING: "Dining", HOSPITAL: "Hospital", LANDMARK: "Landmark", OTHER: "Place",
};

type Place = LatLng & { name: string; category: string; travelMinutes: number; travelMode: "drive" | "walk" };

/**
 * A line-drawn map of what's near the residence: distance rings, and each place
 * with its travel time (square-root distance scale). Server-rendered SVG, no
 * map tiles, no WebGL. The exact address isn't shown before booking.
 */
export function MiniMap({ centre, places }: { centre: LatLng; places: Place[] }) {
  const R = 40;
  const { maxKm, scale, placed } = placeAround(centre, places, R);
  const rings = [1, 5, 15, 40].filter((k) => k < maxKm * 1.2);
  const sorted = [...placed].sort((a, b) => a.travelMinutes - b.travelMinutes);
  return (
    <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center">
      <svg data-reveal="map" viewBox="-50 -50 100 100" role="img" aria-labelledby="mini-map-title" className="w-full max-w-md">
        <title id="mini-map-title">Map of nearby places, centred on the residence</title>
        {rings.map((k) => (
          <g key={k} data-mm-ring>
            <circle r={scale(k)} fill="none" stroke="var(--uns-text)" strokeOpacity={0.12} strokeWidth={0.25} />
            <text x={0} y={-scale(k) - 1} textAnchor="middle" fontSize={2.4} fill="var(--uns-muted)" fontFamily="var(--uns-font-body)">
              {k} km
            </text>
          </g>
        ))}
        {placed.map((p) => (
          <g key={p.name}>
            <line data-mm-route pathLength={1} strokeDasharray={1} strokeDashoffset={0} x1={0} y1={0} x2={p.sx} y2={p.sy} stroke="var(--uns-accent)" strokeOpacity={0.35} strokeWidth={0.25} />
            <circle data-mm-dot cx={p.sx} cy={p.sy} r={1} fill="var(--uns-text)" />
            <text data-mm-tag x={p.sx + (p.sx >= 0 ? 2 : -2)} y={p.sy + 0.9} textAnchor={p.sx >= 0 ? "start" : "end"} fontSize={2.6} fill="var(--uns-text)" fontFamily="var(--uns-font-body)">
              {p.name}
            </text>
          </g>
        ))}
        <circle r={1.8} fill="var(--uns-accent)" />
        <circle r={3.6} fill="none" stroke="var(--uns-accent)" strokeOpacity={0.5} strokeWidth={0.3} />
        {/* A slow pulse from the residence (motion tiers only, see globals.css). */}
        <circle aria-hidden className="mm-pulse" r={3.6} fill="none" stroke="var(--uns-accent)" strokeWidth={0.3} />
      </svg>
      <ol data-reveal="rows" className="flex flex-col">
        {sorted.map((p) => (
          <li key={p.name} className="flex items-baseline justify-between gap-6 border-b border-base-line py-3">
            <span className="flex flex-col">
              <span className="text-text">{p.name}</span>
              <span className="label text-muted">{KIND[p.category] ?? "Place"}</span>
            </span>
            <span className="label tabular shrink-0 text-muted">
              {p.travelMinutes} min {p.travelMode === "walk" ? "walk" : "drive"}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
