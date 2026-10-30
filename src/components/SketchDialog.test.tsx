import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SketchDialog } from "./SketchDialog";

beforeEach(() => {
  class TestPointerEvent extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "mouse";
    }
  }
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  vi.stubGlobal("DOMPoint", class {
    constructor(public x: number, public y: number) {}
    matrixTransform() { return { x: this.x, y: this.y }; }
  });
  Object.defineProperty(SVGElement.prototype, "getScreenCTM", { configurable: true, value: () => ({ a: 1, inverse: () => ({}) }) });
  Object.defineProperty(SVGElement.prototype, "setPointerCapture", { configurable: true, value: () => {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const openSketch = () => render(<SketchDialog open onOpenChange={vi.fn()} parcelId="498900549968" onSave={vi.fn()} />);

it("S Pen previews a foot-snapped wall without committing until OK", () => {
  openSketch();
  const svg = screen.getByLabelText("Sketch drawing area");
  fireEvent.pointerDown(svg, { pointerType: "pen", clientX: 20.3, clientY: 0.2 });
  expect(svg.querySelectorAll("path[stroke-dasharray]")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Close shape" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "OK — place line" }));
  expect(svg.querySelectorAll("path[stroke-dasharray]")).toHaveLength(0);
  expect(svg.textContent).toContain("20'");
});

it("palm touch cannot drag a label after pen input enables palm rejection", () => {
  openSketch();
  for (const direction of ["Right", "Down", "Left"]) {
    fireEvent.change(screen.getByLabelText("Length in feet"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: direction, exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "OK — place line" }));
  }
  fireEvent.click(screen.getByRole("button", { name: "Close shape" }));
  const svg = screen.getByLabelText("Sketch drawing area");
  fireEvent.pointerDown(svg, { pointerType: "pen" });
  const label = screen.getByText("BAS 400sf");
  const x = label.getAttribute("x");
  fireEvent.pointerDown(label, { pointerType: "touch", pointerId: 2, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(svg, { pointerType: "touch", pointerId: 2, clientX: 50, clientY: 50 });
  expect(label.getAttribute("x")).toBe(x);
  fireEvent.pointerDown(label, { pointerType: "pen", pointerId: 3, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(svg, { pointerType: "pen", pointerId: 3, clientX: 15, clientY: 15 });
  expect(label.getAttribute("x")).toBe("15");
});

it("keeps a pending wall when entering and leaving the full-window fallback", async () => {
  openSketch();
  fireEvent.click(screen.getByRole("button", { name: "Right", exact: true }));
  const svg = screen.getByLabelText("Sketch drawing area");
  const before = svg.querySelector("path[stroke-dasharray]")?.getAttribute("d");
  fireEvent.click(screen.getByRole("button", { name: "Full screen sketch" }));
  fireEvent.click(screen.getByRole("button", { name: "Exit full screen sketch" }));
  expect(svg.querySelector("path[stroke-dasharray]")?.getAttribute("d")).toBe(before);
  expect(screen.getByRole("button", { name: "OK — place line" })).toBeEnabled();
});

it("tracks a pen drag to a foot-snapped endpoint and rejects a second pointer", () => {
  openSketch();
  const svg = screen.getByLabelText("Sketch drawing area");
  fireEvent.pointerDown(svg, { pointerType: "pen", pointerId: 3, clientX: 10, clientY: 0 });
  fireEvent.pointerMove(svg, { pointerType: "pen", pointerId: 3, clientX: 25.2, clientY: 0.2 });
  fireEvent.pointerDown(svg, { pointerType: "pen", pointerId: 4, clientX: 80, clientY: 0 });
  fireEvent.pointerMove(svg, { pointerType: "touch", pointerId: 5, clientX: 90, clientY: 0 });
  fireEvent.pointerUp(svg, { pointerType: "pen", pointerId: 3 });
  fireEvent.click(screen.getByRole("button", { name: "OK — place line" }));
  expect(svg.textContent).toContain("25'");
  expect(svg.textContent).not.toContain("80'");
});