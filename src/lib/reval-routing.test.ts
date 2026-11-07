import { expect, it } from "vitest";
import { connectedRoute, type RoadFeature } from "./reval-routing";
import type { SweepParcel } from "./reval";
const p = (pin: string, house: number, street: string, lng: number, lat = 36): SweepParcel => ({ pin, house, street, lat, lng, address: `${house} ${street}`, owner: null, included: true, status: "pending", note: "", reviewedAt: null });
const roads: RoadFeature[] = [
  { properties: { STREET: "MAIN RD" }, geometry: { type: "LineString", coordinates: [[-80, 36], [-79.998, 36]] } },
  { properties: { STREET: "SIDE RD" }, geometry: { type: "LineString", coordinates: [[-79.999, 36], [-79.999, 36.001]] } },
];
it("sweeps a connected side road at its junction, then resumes main-road odds and evens", () => {
  const stops = [p("m1", 101, "MAIN RD", -79.9998), p("m3", 103, "MAIN RD", -79.9982), p("m2", 102, "MAIN RD", -79.9997), p("s1", 1, "SIDE RD", -79.999, 36.0002), p("s3", 3, "SIDE RD", -79.999, 36.0008), p("s2", 2, "SIDE RD", -79.999, 36.0003)];
  const route = connectedRoute(stops, roads, { lat: 36, lng: -80 });
  expect(route.routePins).toEqual(["m1", "s1", "s3", "s2", "m3", "m2"]);
  expect(route.routePath.filter(([lat, lng]) => lat === 36 && lng === -79.999).length).toBeGreaterThanOrEqual(2);
  expect(route.routeMiles).toBeGreaterThan(0);
});
it("refuses disconnected roads rather than making a straight-line jump", () => {
  const disconnected: RoadFeature = { properties: { STREET: "OTHER RD" }, geometry: { type: "LineString", coordinates: [[-79.99, 36], [-79.989, 36]] } };
  expect(() => connectedRoute([p("m1", 101, "MAIN RD", -79.9998), p("x", 1, "OTHER RD", -79.9895)], [...roads, disconnected])).toThrow(/connected route/);
});