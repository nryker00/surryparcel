import createGraph from "ngraph.graph";
import { aStar } from "ngraph.path";
import { distanceFt, type SweepParcel } from "./reval";

type Point = { lat: number; lng: number };
export type RoadFeature = { geometry: { type: "LineString" | "MultiLineString"; coordinates: number[][] | number[][][] }; properties: { STREET?: string; ONEWAY?: string | null } };
export type ConnectedRoute = { routePins: string[]; routePath: [number, number][]; routeMiles: number; routeMode: "driver-side"; routeUncertainPins: string[]; routeInferredPins: string[] };
type RoadSegment = { a: Point; b: Point; road: string; roadBase: string; points: { t: number; id: string; point: Point }[] };
const key = (p: Point) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
// Surry's tax roll and centerline service use different suffix abbreviations.
const ROAD_ALIASES: Record<string, string> = {
  ROAD: "RD", RD: "RD", STREET: "ST", ST: "ST", DRIVE: "DR", DR: "DR", LANE: "LN", LN: "LN",
  AVENUE: "AVE", AV: "AVE", AVE: "AVE", COURT: "CT", CT: "CT", CIRCLE: "CIR", CR: "CIR", CIR: "CIR",
  TRAIL: "TRL", TR: "TRL", TRL: "TRL", HIGHWAY: "HWY", HWY: "HWY", WAY: "WAY", WY: "WAY",
  PARKWAY: "PKWY", PK: "PKWY", PKWY: "PKWY", TERRACE: "TER", TER: "TER", BOULEVARD: "BLVD", BLVD: "BLVD",
  PLACE: "PL", PL: "PL", EXTENSION: "EXT", EXT: "EXT", CROSSING: "XING", XING: "XING",
  POINT: "PT", PT: "PT", FREEWAY: "FWY", FWY: "FWY", TURNPIKE: "TPKE", TPKE: "TPKE",
};
const ROAD_SUFFIXES = new Set(Object.values(ROAD_ALIASES));
const roadWords = (s: string) => s.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).map((word) => ROAD_ALIASES[word] ?? word);
const roadKey = (s: string) => roadWords(s).join("");
const roadBase = (s: string) => {
  const words = roadWords(s);
  if (words.length > 1 && ROAD_SUFFIXES.has(words.at(-1) ?? "")) words.pop();
  return words.join("");
};

/** A pruned shortest-path tree, swept left-first in both directions.
 * Parcel geometry determines the inspection pass, not address parity.
 * This is an inspection heuristic, not turn-restricted navigation or a TSP optimum.
 */
export function connectedRoute(parcels: SweepParcel[], features: RoadFeature[], start?: Point | null): ConnectedRoute {
  const stops = parcels.filter((p) => p.included);
  if (!stops.length) throw new Error("Include at least one property before planning.");
  if (stops.some((p) => p.lat == null || p.lng == null)) throw new Error("Some properties have no map location; exclude them before planning.");
  const graph = createGraph<Point, number>();
  const segments: RoadSegment[] = [];
  for (const f of features) {
    const lines = f.geometry.type === "LineString" ? [f.geometry.coordinates as number[][]] : f.geometry.coordinates as number[][][];
    for (const line of lines) for (let i = 1; i < line.length; i++) {
      const prev = line[i - 1], cur = line[i];
      if (!prev || !cur) continue;
      const a = { lat: prev[1] ?? 0, lng: prev[0] ?? 0 }, b = { lat: cur[1] ?? 0, lng: cur[0] ?? 0 };
      if (key(a) === key(b)) continue;
      segments.push({ a, b, road: roadKey(f.properties.STREET ?? ""), roadBase: roadBase(f.properties.STREET ?? ""), points: [{ t: 0, id: key(a), point: a }, { t: 1, id: key(b), point: b }] });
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
  const placement = new Map<string, { a: Point; b: Point; side: number }>();
  const routeUncertainPins: string[] = [], routeInferredPins: string[] = [];
  const nearestRoad = (p: Point, candidates: RoadSegment[]) => {
    let best: { segment: RoadSegment; t: number; point: Point; distance: number } | undefined;
    for (const segment of candidates) {
      const hit = project(p, segment.a, segment.b);
      if (!best || hit.distance < best.distance) best = { segment, ...hit };
    }
    return best;
  };
  for (const p of stops) {
    if (p.lat == null || p.lng == null) continue;
    const position = { lat: p.lat, lng: p.lng };
    let matches = segments.filter((s) => s.road === roadKey(p.street));
    let inferred = false;
    // A missing or unrecognized suffix may still have one unambiguous road base.
    if (!matches.length) {
      const base = roadBase(p.street);
      matches = base ? segments.filter((s) => s.roadBase === base) : [];
      inferred = matches.length > 0;
    }
    let best = nearestRoad(position, matches);
    // Private drives and tax-road spelling differences use the physical network only
    // when the parcel is genuinely near it; never make an unbounded nearest-road guess.
    if (!best || best.distance > 2500) {
      const nearby = nearestRoad(position, segments);
      if (nearby && nearby.distance <= 500) { best = nearby; inferred = true; }
    }
    if (!best) throw new Error(`No county centerline found for ${p.street} within 500 ft. Check the road name or exclude the property; your existing stop order has been kept.`);
    if (best.distance > 2500) throw new Error(`Couldn't place ${p.address ?? p.pin} on its road. Exclude it or check its address.`);
    const id = key(best.point);
    best.segment.points.push({ t: best.t, id, point: best.point });
    stopNodes.set(p.pin, id);
    const side = (best.segment.b.lng - best.segment.a.lng) * (p.lat - best.point.lat) - (best.segment.b.lat - best.segment.a.lat) * (p.lng - best.point.lng);
    placement.set(p.pin, { a: best.segment.a, b: best.segment.b, side });
    if (best.distance < 6) routeUncertainPins.push(p.pin);
    if (inferred) routeInferredPins.push(p.pin);
  }
  for (const s of segments) {
    s.points.sort((a, b) => a.t - b.t);
    for (const p of s.points) {
      graph.addNode(p.id, p.point);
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
  // Join every stop through shortest county-road paths, then discard unused roads.
  // Starting at a tree leaf avoids an unnecessary extra partial pass without GPS.
  const orderedStops = [...stops].sort((a, b) => {
    if (!start) return (a.lng ?? 0) - (b.lng ?? 0) || (a.lat ?? 0) - (b.lat ?? 0) || a.pin.localeCompare(b.pin);
    return distanceFt(start, { lat: a.lat ?? 0, lng: a.lng ?? 0 }) - distanceFt(start, { lat: b.lat ?? 0, lng: b.lng ?? 0 });
  });
  const anchor = stopNodes.get(orderedStops[0]?.pin ?? "");
  if (!anchor) throw new Error("No mapped stops found.");
  const tree = new Map<string, Set<string>>();
  const connect = (a: string, b: string) => {
    const aa = tree.get(a) ?? new Set<string>(), bb = tree.get(b) ?? new Set<string>();
    aa.add(b); bb.add(a); tree.set(a, aa); tree.set(b, bb);
  };
  tree.set(anchor, new Set());
  // A shortest-path parent tree keeps road loops connected without duplicate visits.
  const attached = new Set<string>([anchor]);
  for (const node of stopNodes.values()) {
    const nodes = path(anchor, node);
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1], b = nodes[i];
      if (a && b && !attached.has(b)) { connect(a, b); attached.add(b); }
    }
  }
  const point = (id: string) => {
    const p = graph.getNode(id)?.data;
    if (!p) throw new Error("A county road connection is missing.");
    return p;
  };
  const roots = [...tree.keys()].filter((id) => start || (tree.get(id)?.size ?? 0) <= 1);
  roots.sort((a, b) => start ? distanceFt(start, point(a)) - distanceFt(start, point(b)) : point(a).lng - point(b).lng || point(a).lat - point(b).lat);
  const root = roots[0] ?? anchor;
  const atNode = new Map<string, SweepParcel[]>();
  for (const p of stops) {
    const node = stopNodes.get(p.pin);
    if (node) atNode.set(node, [...(atNode.get(node) ?? []), p]);
  }
  const routePins: string[] = [], nodePath = [root], inspected = new Set<string>();
  const uncertain = new Set(routeUncertainPins);
  const inspect = (node: string, from: Point, to: Point) => {
    for (const p of atNode.get(node) ?? []) {
      const hit = placement.get(p.pin);
      if (!hit || inspected.has(p.pin)) continue;
      const dot = (hit.b.lng - hit.a.lng) * (to.lng - from.lng) + (hit.b.lat - hit.a.lat) * (to.lat - from.lat);
      if (uncertain.has(p.pin) || hit.side * dot > 0) { routePins.push(p.pin); inspected.add(p.pin); }
    }
  };
  // Iterative DFS avoids stack overflow on large county centerline datasets.
  type Frame = { node: string; parent: string | null; children: string[]; index: number };
  const frame = (node: string, parent: string | null): Frame => {
    const origin = point(node), incoming = parent ? point(parent) : null;
    const children = [...(tree.get(node) ?? [])].filter((id) => id !== parent);
    if (incoming) children.sort((a, b) => {
      const angle = (id: string) => {
        const q = point(id), scale = Math.cos(origin.lat * Math.PI / 180);
        const dx = (origin.lng - incoming.lng) * scale, dy = origin.lat - incoming.lat;
        const ex = (q.lng - origin.lng) * scale, ey = q.lat - origin.lat;
        return Math.atan2(dx * ey - dy * ex, dx * ex + dy * ey);
      };
      return angle(b) - angle(a) || a.localeCompare(b);
    });
    return { node, parent, children, index: 0 };
  };
  const stack: Frame[] = [frame(root, null)];
  const travel = (a: string, b: string) => {
    inspect(a, point(a), point(b));
    nodePath.push(b);
    inspect(b, point(a), point(b));
  };
  while (stack.length) {
    const current = stack[stack.length - 1];
    if (!current) break;
    const child = current.children[current.index++];
    if (child) { travel(current.node, child); stack.push(frame(child, current.node)); }
    else { stack.pop(); if (current.parent) travel(current.node, current.parent); }
  }
  // A single co-located stop has no travel direction to classify.
  if (tree.size === 1) for (const p of stops) {
    routePins.push(p.pin); inspected.add(p.pin);
    if (!uncertain.has(p.pin)) routeUncertainPins.push(p.pin);
  }
  if (inspected.size !== stops.length) throw new Error("Some properties' road side could not be determined. Check their addresses or exclude them before planning.");
  const routePath: [number, number][] = nodePath.map((id) => { const p = point(id); return [p.lat, p.lng]; });
  const feet = routePath.reduce((sum, p, i) => { const prev = routePath[i - 1]; return sum + (prev ? distanceFt({ lat: prev[0], lng: prev[1] }, { lat: p[0], lng: p[1] }) : 0); }, 0);
  return { routePins, routePath, routeMiles: feet / 5280, routeMode: "driver-side", routeUncertainPins, routeInferredPins };
}
