import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route } from "@/routes/index";

describe("Direct map entry", () => {
  it("replaces the home page with the protected map", () => {
    const beforeLoad = Route.options.beforeLoad;
    expect(typeof beforeLoad).toBe("function");
    if (typeof beforeLoad !== "function") return;
    // This redirect has no dependency on router context or session state.
    try {
      Reflect.apply(beforeLoad, undefined, []);
      expect.fail("Home must redirect rather than render a landing page");
    } catch (error) {
      expect(isRedirect(error)).toBe(true);
      if (!isRedirect(error)) throw error;
      expect(error.options.to).toBe("/map");
      expect(error.options.replace).toBe(true);
    }
  });
});