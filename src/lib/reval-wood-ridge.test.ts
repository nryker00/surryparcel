import { expect, it } from "vitest";
import county from "./test-data/wood-ridge-00900.json";
import { connectedRoute, type RoadFeature } from "./reval-routing";
import type { SweepParcel } from "./reval";

it("visits the live 00900 Wood Ridge branch after 250 and resumes at 226 Gilmer Miller", () => {
  // Public county geometry captured 2026-12-09. Ford/entry centerlines have no stops.
  const parcels = county.parcels as SweepParcel[];
  const route = connectedRoute(parcels, county.roads as RoadFeature[]);
  const addresses = route.routePins.map((pin) => parcels.find((p) => p.pin === pin)?.address);
  const target = addresses.indexOf("159 WOOD RIDGE LN");
  expect(target).toBeGreaterThan(0);
  expect(addresses.slice(target - 1, target + 5)).toEqual([
    "250 GILMER MILLER RD", "159 WOOD RIDGE LN", "191 WOOD RIDGE LN",
    "199 WOOD RIDGE LN", "225 WOOD RIDGE LN", "226 GILMER MILLER RD",
  ]);
  expect(new Set(route.routePins).size).toBe(parcels.length);
  expect(route.routePath[0]).toEqual(route.routePath.at(-1));
});
