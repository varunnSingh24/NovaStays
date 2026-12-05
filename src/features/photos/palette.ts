/**
 * Dominant colour + palette by median cut over a small RGB thumbnail.
 * Pure function: takes raw RGB(A) pixels, returns hex colours ordered by how
 * much of the image each covers. Used to tint section backgrounds.
 */

import { theme } from "@/styles/theme.generated";

type Px = [number, number, number];

function toHex([r, g, b]: Px) {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function average(box: Px[]): Px {
  const s = box.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]] as Px, [0, 0, 0] as Px);
  return [s[0] / box.length, s[1] / box.length, s[2] / box.length];
}

function spread(box: Px[]) {
  const lo: Px = [255, 255, 255];
  const hi: Px = [0, 0, 0];
  for (const p of box) {
    for (let c = 0; c < 3; c++) {
      lo[c] = Math.min(lo[c], p[c]);
      hi[c] = Math.max(hi[c], p[c]);
    }
  }
  const ranges = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  const channel = ranges.indexOf(Math.max(...ranges)) as 0 | 1 | 2;
  return { channel, range: ranges[channel], mid: (lo[channel] + hi[channel]) / 2 };
}

export function extractPalette(pixels: Uint8Array, channels: 3 | 4, count = 5): { dominant: string; palette: string[] } {
  const px: Px[] = [];
  for (let i = 0; i + channels - 1 < pixels.length; i += channels) {
    if (channels === 4 && pixels[i + 3] < 128) continue; // skip transparent
    px.push([pixels[i], pixels[i + 1], pixels[i + 2]]);
  }
  if (px.length === 0) return { dominant: theme.colours.base, palette: [theme.colours.base] };

  let boxes: Px[][] = [px];
  while (boxes.length < count) {
    // Split the box with the most colour variation, weighted by how much of the image it covers.
    let idx = -1;
    let best = 0;
    boxes.forEach((b, i) => {
      const score = spread(b).range * Math.sqrt(b.length);
      if (b.length > 1 && score > best) [idx, best] = [i, score];
    });
    if (idx < 0) break; // every box is a single flat colour
    const box = boxes[idx];
    const { channel, mid } = spread(box);
    // Split at the midpoint of the colour range (not the pixel median), so two
    // distinct colours separate cleanly whatever their proportions.
    const low = box.filter((p) => p[channel] <= mid);
    const high = box.filter((p) => p[channel] > mid);
    boxes = [...boxes.slice(0, idx), low, high, ...boxes.slice(idx + 1)];
  }

  const ranked = boxes.filter((b) => b.length).sort((a, b) => b.length - a.length);
  const palette = ranked.map((b) => toHex(average(b)));
  return { dominant: palette[0], palette };
}
