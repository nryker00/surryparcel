import { describe, expect, it } from "vitest";
import { snapPenOffset } from "./sketch-snap";

const angle = (p: { x: number; y: number }) => Math.round(((Math.atan2(p.y, p.x) * 180) / Math.PI + 360) % 360);

describe("snapPenOffset", () => {
  it("snaps near-90° to 90° and rounds length to whole feet", () => {
    const p = snapPenOffset(0.4, 12.3);
    expect(angle(p)).toBe(90);
    expect(Math.hypot(p.x, p.y)).toBeCloseTo(12);
  });
  it("snaps to 30°, 45° and 60°", () => {
    const at = (d: number) => snapPenOffset(10 * Math.cos((d * Math.PI) / 180), 10 * Math.sin((d * Math.PI) / 180));
    expect(angle(at(32))).toBe(30);
    expect(angle(at(47))).toBe(45);
    expect(angle(at(58))).toBe(60);
  });
  it("returns no segment under one foot", () => {
    expect(snapPenOffset(0.3, 0.2)).toEqual({ x: 0, y: 0 });
  });
});
