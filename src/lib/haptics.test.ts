import { afterEach, expect, it, vi } from "vitest";
import { fieldHaptic } from "./haptics";
afterEach(() => vi.restoreAllMocks());
it("uses gentle select, corner and saved-item vibration patterns", () => {
  const vibrate = vi.fn();
  Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
  fieldHaptic("select"); fieldHaptic("snap"); fieldHaptic("save");
  expect(vibrate.mock.calls).toEqual([[8], [12], [[15, 35, 15]]]);
});
it("never breaks saving when device vibration is unavailable", () => {
  Object.defineProperty(navigator, "vibrate", { configurable: true, value: () => { throw new Error("Disabled"); } });
  expect(() => fieldHaptic("save")).not.toThrow();
});