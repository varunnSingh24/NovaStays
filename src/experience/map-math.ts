/**
 * Small-area map maths shared by the Neighbourhood chapter and the property
 * page's mini-map. Pure.
 */
export type LatLng = { lat: number; lng: number };

/** Local projection: kilometres east (x) and north (y) of the centre. Fine within ~100 km. */
export function km(c: LatLng, p: LatLng) {
  return { x: (p.lng - c.lng) * 111.32 * Math.cos((c.lat * Math.PI) / 180), y: (p.lat - c.lat) * 110.57 };
}

/**
 * Place points around a centre on a square-root distance scale, so a café 300 m
 * away and an airport 30 km away both fit. Returns SVG coordinates (y down)
 * within radius `R` of the origin.
 */
export function placeAround<T extends LatLng>(centre: LatLng, places: T[], R: number) {
  const pts = places.map((p) => ({ ...p, ...km(centre, p) }));
  const maxKm = Math.max(1, ...pts.map((p) => Math.hypot(p.x, p.y)));
  const scale = (d: number) => (Math.sqrt(d) / Math.sqrt(maxKm)) * R;
  return {
    maxKm,
    scale,
    placed: pts.map((p) => {
      const d = Math.hypot(p.x, p.y) || 0.001;
      const r = scale(d);
      return { ...p, distanceKm: d, sx: (p.x / d) * r, sy: (-p.y / d) * r };
    }),
  };
}
