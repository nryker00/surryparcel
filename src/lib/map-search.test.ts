import { defaultParseSearch } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { mapSearchSchema } from "./map-search";

describe("parcel link validation", () => {
  it("allows only the Find Me and Search shortcut actions", () => {
    expect(mapSearchSchema.parse(defaultParseSearch("?action=locate")).action).toBe("locate");
    expect(mapSearchSchema.parse(defaultParseSearch("?action=search")).action).toBe("search");
    expect(mapSearchSchema.parse(defaultParseSearch("?action=elsewhere")).action).toBeUndefined();
  });
  it("opens the reported unquoted numeric parcel link", () => {
    expect(mapSearchSchema.parse(defaultParseSearch("?parcel=498900549968"))).toEqual({ parcel: "498900549968" });
  });
  it("preserves quoted parcel links including leading zeroes", () => {
    expect(mapSearchSchema.parse(defaultParseSearch("?parcel=%22001234567890%22"))).toEqual({ parcel: "001234567890" });
  });
  it("ignores unsupported parcel query values instead of throwing", () => {
    expect(mapSearchSchema.parse(defaultParseSearch("?parcel=true"))).toEqual({ parcel: undefined });
  });
});