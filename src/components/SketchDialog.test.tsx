import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SketchDialog } from "./SketchDialog";

beforeEach(() => {
  class TestPointerEvent extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      Object.defineProperty(this, "clientX", { value: init.clientX ?? 0 });
      Object.defineProperty(this, "clientY", { value: init.clientY ?? 0 });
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

it("S Pen hover previews a snapped wall with its length, and a tap commits it", () => {
  openSketch();
  const svg = screen.getByLabelText("Sketch drawing area");
  fireEvent.pointerMove(svg, { pointerType: "pen", buttons: 0, clientX: 20.3, clientY: 0.8 });
  expect(svg.querySelectorAll("path[stroke-dasharray]")).toHaveLength(1);
  expect(svg.textContent).toContain("20' · 0°");
  fireEvent.pointerDown(svg, { pointerType: "pen", clientX: 20.3, clientY: 0.8 });
  expect(svg.querySelectorAll("path[stroke-dasharray]")).toHaveLength(0);
  expect(svg.textContent).toContain("20'");
});

it("palm touch cannot drag a label after pen input enables palm rejection", () => {
  openSketch();
  for (const direction of ["Right", "Down", "Left"]) {
    fireEvent.change(screen.getByLabelText("Length in feet"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${direction}$`) }));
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
  fireEvent.click(screen.getByRole("button", { name: /^Right$/ }));
  const svg = screen.getByLabelText("Sketch drawing area");
  const before = svg.querySelector("path[stroke-dasharray]")?.getAttribute("d");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Full screen sketch" })); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Exit full screen sketch" })); });
  expect(svg.querySelector("path[stroke-dasharray]")?.getAttribute("d")).toBe(before);
  expect(screen.getByRole("button", { name: "OK — place line" })).toBeEnabled();
});

it("pen tap commits once and ignores a second pointer while held", () => {
  openSketch();
  const svg = screen.getByLabelText("Sketch drawing area");
  fireEvent.pointerDown(svg, { pointerType: "pen", pointerId: 3, clientX: 25.2, clientY: 0.2 });
  fireEvent.pointerDown(svg, { pointerType: "pen", pointerId: 4, clientX: 80, clientY: 0 });
  fireEvent.pointerUp(svg, { pointerType: "pen", pointerId: 3 });
  expect(svg.textContent).toContain("25'");
  expect(svg.textContent).not.toContain("80'");
});
it("executes final voice batches once while interim words leave the drawing unchanged", () => {
  let rec: { onresult?: (event: unknown) => void } | undefined;
  class Recognition {
    onresult?: (event: unknown) => void;
    start() { rec = this; }
    stop() {}
  }
  vi.stubGlobal("SpeechRecognition", Recognition);
  openSketch();
  fireEvent.click(screen.getByRole("button", { name: /^Voice$/ }));
  const emit = (text: string, final: boolean, resultIndex = 0, previous?: string) => {
    const result = Object.assign([{ transcript: text }], { isFinal: final });
    const results = previous ? [Object.assign([{ transcript: previous }], { isFinal: true }), result] : [result];
    act(() => rec?.onresult?.({ resultIndex, results }));
  };
  const svg = screen.getByLabelText("Sketch drawing area");
  emit("right 24", false);
  expect(svg.textContent).not.toContain("24'");
  emit("right 24, up 16, left 24, close", true);
  expect(svg.textContent).toContain("BAS 384sf");
  // An unchanged earlier final result is ignored on a subsequent result event.
  emit("new area garage", true, 1, "right 24, up 16, left 24, close");
  expect(screen.getByRole("dialog").textContent).toContain("Finished garage");
  expect(screen.getByLabelText("Save to parcel")).toBeEnabled();
});

it("retains snapped angle and whole-foot precision after toggling the palette", () => {
  openSketch();
  fireEvent.click(screen.getByRole("button", { name: /^S Pen$/ }));
  const svg = screen.getByLabelText("Sketch drawing area");
  fireEvent.pointerMove(svg, { pointerType: "pen", buttons: 0, clientX: 20.3, clientY: .8 });
  expect(svg.textContent).toContain("20' · 0°");
  fireEvent.click(screen.getByRole("button", { name: /^Angle snapping$/ }));
  expect(screen.getByRole("button", { name: /^Angle snapping$/ })).toHaveAttribute("aria-pressed", "false");
  const currentSvg = screen.getByLabelText("Sketch drawing area");
  fireEvent.pointerMove(currentSvg, { pointerType: "pen", buttons: 0, clientX: 20.3, clientY: .8 });
  expect(currentSvg.textContent).toContain("20.3' · 357.7°");
});
