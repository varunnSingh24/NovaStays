import "server-only";
import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";

/**
 * Floor plan SVG authoring convention (docs/PLAN.md §1 #15):
 *   <svg viewBox="…">
 *     <g id="walls"> closed shapes (path/polygon/rect), one per wall mass </g>
 *     <g id="rooms"> shapes with data-room="Living" (optional data-area-sqft) </g>
 *   </svg>
 * Uploads are sanitised (no scripts, event handlers, external references) before
 * they're stored or rendered.
 */

export type RoomInfo = { label: string; centroid: [number, number]; areaSqft: number | null };
export type ParsedPlan = { markup: string; viewBox: [number, number, number, number]; rooms: RoomInfo[]; wallShapes: number };

export class PlanError extends Error {}

function numbers(s: string) {
  return (s.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);
}

/** Rough centre of a shape, good enough to place a label or hotspot. */
function centroid(el: Element): [number, number] {
  const tag = el.tagName.toLowerCase();
  const n = (a: string) => Number(el.getAttribute(a) ?? 0);
  if (tag === "rect") return [n("x") + n("width") / 2, n("y") + n("height") / 2];
  if (tag === "circle" || tag === "ellipse") return [n("cx"), n("cy")];
  const raw = tag === "polygon" || tag === "polyline" ? (el.getAttribute("points") ?? "") : (el.getAttribute("d") ?? "");
  // Path data: assumes absolute commands (what design tools export). Averaging the points is close enough for a label.
  const v = numbers(raw);
  const xs = v.filter((_, i) => i % 2 === 0);
  const ys = v.filter((_, i) => i % 2 === 1);
  if (!xs.length || !ys.length) return [0, 0];
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

export function parseFloorPlan(svgText: string): ParsedPlan {
  if (svgText.length > 2_000_000) throw new PlanError("That SVG is over 2 MB. Simplify it in your design tool and export again.");
  const window = new JSDOM("").window;
  const purify = createDOMPurify(window as unknown as Parameters<typeof createDOMPurify>[0]);
  const clean = purify.sanitize(svgText, {
    USE_PROFILES: { svg: true, svgFilters: false },
    ADD_ATTR: ["data-room", "data-area-sqft", "id"],
    FORBID_TAGS: ["image", "foreignObject", "use", "script", "style", "a"],
    FORBID_ATTR: ["href", "xlink:href", "style"],
  });
  let doc: Document;
  try {
    doc = new JSDOM(clean, { contentType: "image/svg+xml" }).window.document;
  } catch {
    throw new PlanError("This doesn't look like an SVG file.");
  }
  const svg = doc.documentElement;
  if (svg.tagName.toLowerCase() !== "svg") throw new PlanError("This doesn't look like an SVG file.");

  const vb = numbers(svg.getAttribute("viewBox") ?? "");
  const viewBox: [number, number, number, number] =
    vb.length === 4 ? [vb[0], vb[1], vb[2], vb[3]] : [0, 0, Number(svg.getAttribute("width")) || 1000, Number(svg.getAttribute("height")) || 1000];

  const shapes = "path, polygon, rect, polyline";
  const walls = doc.querySelector("#walls");
  if (!walls) throw new PlanError('The plan needs a group with id="walls" holding the wall shapes.');
  const wallShapes = walls.querySelectorAll(shapes).length;
  if (!wallShapes) throw new PlanError('The "walls" group is empty. Draw walls as closed shapes inside it.');

  const roomEls = [...doc.querySelectorAll("#rooms [data-room]")];
  if (!roomEls.length) throw new PlanError('Label each room: put its shape inside a group with id="rooms" and give it data-room="Living" (or similar).');
  const rooms = roomEls.map((el) => ({
    label: (el.getAttribute("data-room") ?? "").trim().slice(0, 40) || "Room",
    centroid: centroid(el),
    areaSqft: Number(el.getAttribute("data-area-sqft")) || null,
  }));

  return { markup: svg.outerHTML, viewBox, rooms, wallShapes };
}
