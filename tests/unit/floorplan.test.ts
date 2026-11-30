import { describe, expect, it } from "vitest";
import { PlanError, parseFloorPlan } from "@/features/floorplans/svg";

const good = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" onload="alert(1)">
  <script>alert('x')</script>
  <g id="walls">
    <rect x="0" y="0" width="1200" height="20"/>
    <path d="M0 0 L20 0 L20 800 L0 800 Z" onclick="steal()"/>
  </g>
  <g id="rooms">
    <rect data-room="Living" data-area-sqft="320" x="20" y="20" width="600" height="400"/>
    <polygon data-room="Bedroom 1" points="620,20 1180,20 1180,420 620,420"/>
  </g>
  <image href="https://evil.example/track.png"/>
  <a href="javascript:alert(1)"><text>click</text></a>
</svg>`;

describe("floor plan SVG", () => {
  it("strips scripts, handlers, external images and links", () => {
    const p = parseFloorPlan(good);
    expect(p.markup).not.toMatch(/script|onload|onclick|javascript:|evil\.example|<image|<a /i);
    expect(p.markup).toContain('data-room="Living"');
  });

  it("finds rooms with their centres and areas", () => {
    const p = parseFloorPlan(good);
    expect(p.viewBox).toEqual([0, 0, 1200, 800]);
    expect(p.wallShapes).toBe(2);
    expect(p.rooms).toEqual([
      { label: "Living", centroid: [320, 220], areaSqft: 320 },
      { label: "Bedroom 1", centroid: [900, 220], areaSqft: null },
    ]);
  });

  it("explains what's missing in plain words", () => {
    expect(() => parseFloorPlan(`<svg viewBox="0 0 10 10"><g id="rooms"><rect data-room="A"/></g></svg>`)).toThrow(/id="walls"/);
    expect(() => parseFloorPlan(`<svg viewBox="0 0 10 10"><g id="walls"></g></svg>`)).toThrow(/"walls" group is empty/);
    expect(() => parseFloorPlan(`<svg viewBox="0 0 10 10"><g id="walls"><rect/></g></svg>`)).toThrow(/data-room/);
    expect(() => parseFloorPlan("<html><body>hi</body></html>")).toThrow(PlanError);
  });
});
