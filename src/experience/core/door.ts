/**
 * The Arrival doorway in pixels, matching the CSS in chapters/arrival.tsx:
 *   phones  side inset = max(margin, 50% − min(19vw, 15rem))
 *   ≥768px  side inset = 50% − min(14vw, 13rem)
 *   top 13svh, top-corner radius 0.9rem; margin = clamp(1rem, 4vw, 4rem)
 * Shared by the preloader (tiles assemble into it) and the WebGL scene (its mask).
 */
export function doorRect(vw: number, vh: number, rem = 16) {
  const margin = Math.min(4 * rem, Math.max(rem, vw * 0.04));
  const inset = vw >= 768 ? vw / 2 - Math.min(vw * 0.14, 13 * rem) : Math.max(margin, vw / 2 - Math.min(vw * 0.19, 15 * rem));
  return { x: inset, y: vh * 0.13, w: vw - inset * 2, h: vh * 0.87, r: 0.9 * rem };
}
