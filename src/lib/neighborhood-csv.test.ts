import { expect, it } from "vitest";
import { neighborhoodLabel, parseNeighborhoodCsv } from "./neighborhood-csv";

it("reads parcel and neighborhood columns by header in any order", () => {
  expect(parseNeighborhoodCsv("NBHD,Owner,PIN\n0412,Smith,5020-15-73-3929\n")).toEqual([{ pin: "5020157339 29".replace(" ", ""), neighborhood: "0412" }]);
});

it("falls back to first column = parcel, second = neighborhood without a header", () => {
  expect(parseNeighborhoodCsv("502015733929,0412\n502015742283,0413")).toEqual([
    { pin: "502015733929", neighborhood: "0412" },
    { pin: "502015742283", neighborhood: "0413" },
  ]);
});

it("skips rows missing a neighborhood", () => {
  expect(parseNeighborhoodCsv("Parcel,Neighborhood\n502015733929,\n502015742283,0413")).toEqual([{ pin: "502015742283", neighborhood: "0413" }]);
});

it("ignores Tax Year and preserves parcel, neighborhood code and neighborhood name", () => {
  expect(parseNeighborhoodCsv('Tax Year,Neighborhood Name,Parcel Number,Neighborhood,Other\n2026,Ararat,502015733929,00200,ignored')).toEqual([
    { pin: "502015733929", neighborhood: "00200", neighborhoodName: "Ararat" },
  ]);
});

it("combines the neighborhood code and name without losing leading zeros", () => {
  expect(neighborhoodLabel("00200", "Ararat")).toBe("00200 - Ararat");
  expect(neighborhoodLabel("00200", null)).toBe("00200");
});
