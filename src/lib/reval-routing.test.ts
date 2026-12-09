import { expect, it } from "vitest";
import { connectedRoute, type RoadFeature } from "./reval-routing";
import type { SweepParcel } from "./reval";
const p = (pin: string, house: number, street: string, lng: number, lat = 36): SweepParcel => ({ pin, house, street, lat, lng, address: `${house} ${street}`, owner: null, included: true, status: "pending", note: "", reviewedAt: null });
const roads: RoadFeature[] = [
  { properties: { STREET: "MAIN RD" }, geometry: { type: "LineString", coordinates: [[-80, 36], [-79.998, 36]] } },
  { properties: { STREET: "SIDE RD" }, geometry: { type: "LineString", coordinates: [[-79.999, 36], [-79.999, 36.001]] } },
];
const stops = [
  p("m1", 101, "MAIN RD", -79.9998, 36.0001), p("m3", 103, "MAIN RD", -79.9982, 36.0001),
  p("m2", 102, "MAIN RD", -79.9997, 35.9999), p("m4", 104, "MAIN RD", -79.9983, 35.9999),
  p("s1", 1, "SIDE RD", -79.9991, 36.0002), p("s3", 3, "SIDE RD", -79.9991, 36.0008), p("s2", 2, "SIDE RD", -79.9989, 36.0003),
];
it("visits the left-side branch between main-road houses, then inspects the opposite side on return", () => {
  const route = connectedRoute(stops, roads, { lat: 36, lng: -80 });
  expect(route.routePins).toEqual(["m1", "s1", "s3", "s2", "m3", "m4", "m2"]);
  expect(route.routePath.filter(([lat, lng]) => lat === 36 && lng === -79.999).length).toBe(3);
  expect(route.routeUncertainPins).toEqual([]);
  expect(route.routeMode).toBe("driver-side");
});
it("uses physical driver-side position rather than assuming odd addresses are on the left", () => {
  const route = connectedRoute([p("even-left", 102, "MAIN RD", -79.9998, 36.0001), p("odd-right", 101, "MAIN RD", -79.9997, 35.9999), p("left-end", 104, "MAIN RD", -79.9982, 36.0001)], roads);
  expect(route.routePins).toEqual(["even-left", "left-end", "odd-right"]);
});
it("handles a right-side branch on the return pass without zigzagging", () => {
  const south: RoadFeature = { properties: { STREET: "SOUTH RD" }, geometry: { type: "LineString", coordinates: [[-79.999, 36], [-79.999, 35.999]] } };
  const route = connectedRoute([...stops.filter((p) => p.street === "MAIN RD"), p("south-out", 1, "SOUTH RD", -79.9989, 35.9992), p("south-back", 2, "SOUTH RD", -79.9991, 35.9997)], [...roads, south]);
  expect(route.routePins).toEqual(["m1", "m3", "m4", "south-out", "south-back", "m2"]);
});
it("makes each road-edge pass once in each direction and includes every stop once", () => {
  const route = connectedRoute(stops, roads);
  const edges = new Map<string, number>();
  for (let i = 1; i < route.routePath.length; i++) {
    const a = route.routePath[i - 1], b = route.routePath[i];
    if (a && b) { const id = [a.join(","), b.join(",")].sort().join("|"); edges.set(id, (edges.get(id) ?? 0) + 1); }
  }
  expect([...edges.values()].every((v) => v === 2)).toBe(true);
  expect(new Set(route.routePins).size).toBe(stops.length);
  expect(route.routePath[0]).toEqual(route.routePath.at(-1));
  expect(route.routeMiles).toBeGreaterThan(0);
  expect(route.routeMiles).toBeLessThan(0.5);
});
it("reverses driver-side inspection order when starting at the east end", () => {
  const route = connectedRoute(stops.filter((p) => p.street === "MAIN RD"), roads, { lat: 36, lng: -79.998 });
  expect(route.routePins).toEqual(["m4", "m2", "m1", "m3"]);
});
it("flags centroids on the road instead of claiming a verified driver-side view", () => {
  const route = connectedRoute([p("unknown", 101, "MAIN RD", -79.9998), p("known", 103, "MAIN RD", -79.9982, 36.0001)], roads);
  expect(route.routeUncertainPins).toEqual(["unknown"]);
});
it("refuses disconnected roads rather than making a straight-line jump", () => {
  const disconnected: RoadFeature = { properties: { STREET: "OTHER RD" }, geometry: { type: "LineString", coordinates: [[-79.99, 36], [-79.989, 36]] } };
  expect(() => connectedRoute([p("m1", 101, "MAIN RD", -79.9998, 36.0001), p("x", 1, "OTHER RD", -79.9895, 36.0001)], [...roads, disconnected])).toThrow(/connected route/);
});
it("omits excluded parcels from the vehicle sweep", () => {
  const route = connectedRoute(stops.map((p) => ({ ...p, included: p.pin !== "m4" })), roads);
  expect(route.routePins).not.toContain("m4");
  expect(route.routePins).toHaveLength(stops.length - 1);
});
it.each([
  ["HUNDRED ACRE WOOD TR", "HUNDRED ACRE WOOD TRL"],
  ["LAUREL BLUFF TR", "LAUREL BLUFF TRL"],
  ["SILVER SMITH TR", "SILVER SMITH TRL"],
  ["WYOMING WY", "WYOMING WAY"],
  ["OAK AV", "OAK AVE"],
  ["PINE PK", "PINE PKWY"],
  ["CEDAR CR", "CEDAR CIR"],
])("matches tax-road %s to county centerline %s", (taxRoad, countyRoad) => {
  const centerline: RoadFeature = { properties: { STREET: countyRoad }, geometry: { type: "LineString", coordinates: [[-80, 36], [-79.999, 36]] } };
  const route = connectedRoute([p("alias", 1, taxRoad, -79.9995, 36.0001)], [centerline]);
  expect(route.routePins).toEqual(["alias"]);
  expect(route.routeInferredPins).toEqual([]);
});
it("falls back to the road base when only the suffix is missing", () => {
  const centerline: RoadFeature = { properties: { STREET: "HUNDRED ACRE WOOD TRL" }, geometry: { type: "LineString", coordinates: [[-80, 36], [-79.999, 36]] } };
  const route = connectedRoute([p("base", 1, "HUNDRED ACRE WOOD", -79.9995, 36.0001)], [centerline]);
  expect(route.routePins).toEqual(["base"]);
  expect(route.routeInferredPins).toEqual(["base"]);
});
it("uses a centerline within 500 feet for a private or differently named side road", () => {
  const centerline: RoadFeature = { properties: { STREET: "LAUREL BLUFF TRL" }, geometry: { type: "LineString", coordinates: [[-80, 36], [-79.999, 36]] } };
  const route = connectedRoute([p("nearby", 1, "PRIVATE ACCESS", -79.9995, 36.0001)], [centerline]);
  expect(route.routePins).toEqual(["nearby"]);
  expect(route.routeInferredPins).toEqual(["nearby"]);
});
it("refuses an unmatched road beyond the 500-foot physical fallback", () => {
  const centerline: RoadFeature = { properties: { STREET: "LAUREL BLUFF TRL" }, geometry: { type: "LineString", coordinates: [[-80, 36], [-79.999, 36]] } };
  expect(() => connectedRoute([p("far", 1, "PRIVATE ACCESS", -79.9995, 36.002)], [centerline])).toThrow(/within 500 ft/);
});

it("retains a zero-stop connector and enters its side road between neighboring main-road stops", () => {
  const connector: RoadFeature = { properties: { STREET: "EMPTY CONNECTOR" }, geometry: { type: "LineString", coordinates: [[-79.999, 36], [-79.999, 36.0003]] } };
  const branch: RoadFeature = { properties: { STREET: "WOOD RIDGE LN" }, geometry: { type: "LineString", coordinates: [[-79.999, 36.0003], [-79.998, 36.0003]] } };
  const route = connectedRoute([...stops.filter((p) => p.street === "MAIN RD"), p("159", 159, "WOOD RIDGE LN", -79.9988, 36.0004), p("225", 225, "WOOD RIDGE LN", -79.9982, 36.0002)], [roads[0]!, connector, branch], { lat: 36, lng: -80 });
  expect(route.routePins).toEqual(["m1", "159", "225", "m3", "m4", "m2"]);
  expect(route.routePath).toContainEqual([36.0003, -79.999]);
});

it("plans duplicate county records as a single inspection", () => {
  expect(connectedRoute([...stops, stops[0]!], roads).routePins).toEqual(connectedRoute(stops, roads).routePins);
});
