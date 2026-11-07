import createGraph from "ngraph.graph";
import { aStar } from "ngraph.path";
import { distanceFt, orderRoad, type SweepParcel } from "./reval";

type Point = { lat: number; lng: number };
export type RoadFeature = { geometry: { type: "LineString" | "MultiLineString"; coordinates: number[][] | number[][][] }; properties: { STREET?: string; ONEWAY?: string | null } };
export type ConnectedRoute = { routePins: string[]; routePath: [number, number][]; routeMiles: number };
const key = (p: Point) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
const roadKey = (s: string) => s.toUpperCase().replace(/\b(ROAD|STREET|DRIVE|LANE|AVENUE|COURT|CIRCLE|TRAIL|HIGHWAY)\b/g, (v) => ({ ROAD: "RD", STREET: "ST", DRIVE: "DR", LANE: "LN", AVENUE: "AVE", COURT: "CT", CIRCLE: "CIR", TRAIL: "TRL", HIGHWAY: "HWY" })[v] ?? v).replace(/[^A-Z0-9]/g, "");

/** County centerline paths, with side-road sweeps inserted when a junction is encountered.
 * Keeps each road's odd/even order. Shortest graph paths connect stops; not a TSP optimum.
 */
export function connectedRoute(parcels: SweepParcel[], features: RoadFeature[], start?: Point | null): ConnectedRoute {
  const stops = parcels.filter((p) => p.included);
  if (!stops.length) throw new Error("Include at least one property before planning.");
  if (stops.some((p) => p.lat == null || p.lng == null)) throw new Error("Some properties have no map location; exclude them before planning.");
  const graph = createGraph<Point, number>();
  const segments: { a: Point; b: Point; road: string; points: { t: number; id: string; point: Point }[] }[] = [];
  for (const f of features) {
    const lines = f.geometry.type === "LineString" ? [f.geometry.coordinates as number[][]] : f.geometry.coordinates as number[][][];
    for (const line of lines) for (let i = 1; i < line.length; i++) {
      const prev = line[i - 1], cur = line[i];
      if (!prev || !cur) continue;
      const a = { lat: prev[1] ?? 0, lng: prev[0] ?? 0 }, b = { lat: cur[1] ?? 0, lng: cur[0] ?? 0 };
      if (key(a) === key(b)) continue;
      segments.push({ a, b, road: roadKey(f.properties.STREET ?? ""), points: [{ t: 0, id: key(a), point: a }, { t: 1, id: key(b), point: b }] });
    }
  }
  if (!segments.length) throw new Error("County road connections are unavailable. Your sweep has been kept; try planning again later.");
  const project = (p: Point, a: Point, b: Point) => {
    const scale = Math.cos(p.lat * Math.PI / 180);
    const dx = (b.lng - a.lng) * scale, dy = b.lat - a.lat;
    const t = Math.max(0, Math.min(1, (((p.lng - a.lng) * scale * dx) + (p.lat - a.lat) * dy) / (dx * dx + dy * dy)));
    const point = { lat: a.lat + t * (b.lat - a.lat), lng: a.lng + t * (b.lng - a.lng) };
    return { t, point, distance: distanceFt(p, point) };
  };
  // Join endpoints that fall on another centerline (T junctions), without joining
  // interior line crossings that might be bridges. County coordinates snap ~3 ft.
  const endpoints = new Map<string, Point>();
  for (const s of segments) { endpoints.set(key(s.a), s.a); endpoints.set(key(s.b), s.b); }
  for (const [id, p] of endpoints) for (const s of segments) {
    if (id === key(s.a) || id === key(s.b)) continue;
    if (p.lat < Math.min(s.a.lat, s.b.lat) - .00002 || p.lat > Math.max(s.a.lat, s.b.lat) + .00002 || p.lng < Math.min(s.a.lng, s.b.lng) - .00002 || p.lng > Math.max(s.a.lng, s.b.lng) + .00002) continue;
    const hit = project(p, s.a, s.b);
    if (hit.distance <= 6) s.points.push({ t: hit.t, id, point: p });
  }
  const stopNodes = new Map<string, string>();
  const roadsAt = new Map<string, Set<string>>();
  for (const p of stops) {
    if (p.lat == null || p.lng == null) continue;
    const matches = segments.filter((s) => s.road === roadKey(p.street));
    if (!matches.length) throw new Error(`No county centerline found for ${p.street}. Your existing stop order has been kept.`);
    let best: { segment: typeof segments[number]; t: number; point: Point; distance: number } | undefined;
    for (const segment of matches) {
      const hit = project({ lat: p.lat, lng: p.lng }, segment.a, segment.b);
      if (!best || hit.distance < best.distance) best = { segment, ...hit };
    }
    if (!best || best.distance > 2500) throw new Error(`Couldn't place ${p.address ?? p.pin} on its road. Exclude it or check its address.`);
    const id = key(best.point);
    best.segment.points.push({ t: best.t, id, point: best.point });
    stopNodes.set(p.pin, id);
  }
  for (const s of segments) {
    s.points.sort((a, b) => a.t - b.t);
    for (const p of s.points) {
      graph.addNode(p.id, p.point);
      const roads = roadsAt.get(p.id) ?? new Set<string>(); roads.add(s.road); roadsAt.set(p.id, roads);
    }
    for (let i = 1; i < s.points.length; i++) {
      const a = s.points[i - 1], b = s.points[i];
      if (a && b && a.id !== b.id) graph.addLink(a.id, b.id, distanceFt(a.point, b.point));
    }
  }
  const finder = aStar(graph, { distance: (_a, _b, link) => link.data, heuristic: (a, b) => distanceFt(a.data, b.data) });
  const paths = new Map<string, string[]>();
  const path = (a: string, b: string) => {
    if (a === b) return [a];
    const k = `${a}|${b}`, cached = paths.get(k);
    if (cached) return cached;
    const nodes = finder.find(a, b).map((n) => String(n.id)).reverse();
    if (!nodes.length) throw new Error("These roads do not form a connected route in the county data. Exclude disconnected roads or plan them as a separate sweep.");
    paths.set(k, nodes); return nodes;
  };
  const groups = new Map<string, SweepParcel[]>();
  for (const p of stops) { const r = roadKey(p.street); groups.set(r, [...(groups.get(r) ?? []), p]); }
  for (const [r, list] of groups) groups.set(r, orderRoad(list));
  const firsts = [...groups.entries()].map(([road, list]) => ({ road, node: stopNodes.get(list[0]?.pin ?? "") }));
  firsts.sort((a, b) => {
    if (!start) return a.road.localeCompare(b.road);
    const ap = a.node ? graph.getNode(a.node)?.data : null, bp = b.node ? graph.getNode(b.node)?.data : null;
    return (ap ? distanceFt(start, ap) : Infinity) - (bp ? distanceFt(start, bp) : Infinity);
  });
  const initial = firsts[0];
  if (!initial?.node) throw new Error("No mapped stops found.");
  // Validate the complete connected component before changing any route.
  for (const node of stopNodes.values()) path(initial.node, node);
  const visited = new Set<string>();
  const routePins: string[] = [], nodePath: string[] = [initial.node];
  let here = initial.node;
  const append = (node: string) => { if (nodePath[nodePath.length - 1] !== node) nodePath.push(node); here = node; };
  const visitRoad = (road: string, returnTo?: string) => {
    if (visited.has(road)) return;
    visited.add(road);
    const walkTo = (destination: string, allowBranches: boolean) => {
      // Recalculate from the junction after each detour; no straight-line jumps.
      for (const node of path(here, destination)) {
        append(node);
        if (allowBranches) for (const branch of roadsAt.get(node) ?? []) {
          if (groups.has(branch) && !visited.has(branch)) visitRoad(branch, node);
        }
      }
    };
    for (const p of groups.get(road) ?? []) {
      const node = stopNodes.get(p.pin);
      if (!node) continue;
      walkTo(node, true); routePins.push(p.pin);
    }
    if (returnTo) walkTo(returnTo, true);
  };
  visitRoad(initial.road);
  while (visited.size < groups.size) {
    const candidates = firsts.filter((r) => !visited.has(r.road) && r.node);
    candidates.sort((a, b) => {
      const length = (node?: string) => node ? path(here, node).reduce((sum, id, i, nodes) => {
        const prev = nodes[i - 1], p = graph.getNode(id)?.data, q = prev ? graph.getNode(prev)?.data : null;
        return sum + (p && q ? distanceFt(p, q) : 0);
      }, 0) : Infinity;
      return length(a.node) - length(b.node);
    });
    const road = candidates[0]; if (!road) break; visitRoad(road.road);
  }
  const routePath: [number, number][] = nodePath.map((id) => { const p = graph.getNode(id)?.data; return [p?.lat ?? 0, p?.lng ?? 0]; });
  const feet = routePath.reduce((sum, p, i) => { const prev = routePath[i - 1]; return sum + (prev ? distanceFt({ lat: prev[0], lng: prev[1] }, { lat: p[0], lng: p[1] }) : 0); }, 0);
  return { routePins, routePath, routeMiles: feet / 5280 };
}