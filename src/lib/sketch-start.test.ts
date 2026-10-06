import { describe, expect, it } from "vitest";
import { activeSketchEnd } from "./sketch-start";

describe("new subarea start", () => {
  const points = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 15 }];
  it("starts at the active open end rather than the original start", () => {
    expect(activeSketchEnd(points, { x: 0, y: 0 })).toEqual({ x: 20, y: 15 });
  });
  it("follows the active end after switching open ends", () => {
    expect(activeSketchEnd([...points].reverse(), { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });
});