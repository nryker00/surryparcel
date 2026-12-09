// Neighborhood reval sweeps: pure ordering/export helpers plus device-local sweep storage.
export type SweepParcel = {
  pin: string;
  house: number | null;
  street: string;
  address: string | null;
  owner: string | null;
  lat: number | null;
  lng: number | null;
  included: boolean;
  status: "pending" | "nochange" | "changed";
  note: string;
  reviewedAt: string | null;
};
export type Sweep = { id: string; name: string; township: string | null; roads: string[]; parcels: SweepParcel[]; created: string; routePins?: string[] | undefined; routePath?: [number, number][] | undefined; routeMiles?: number | undefined; routeMode?: "driver-side" | undefined; routeUncertainPins?: string[] | undefined; routeInferredPins?: string[] | undefined };

/** County multipart records and legacy sweeps must never create two inspections for one PIN. */
export function uniqueSweepParcels(parcels: SweepParcel[]): SweepParcel[] {
  const seen = new Set<string>();
  return parcels.filter((p) => {
    if (seen.has(p.pin)) return false;
    seen.add(p.pin); return true;
  });
}

export function hasBuilding(p: { ParcelBuildingValue?: number | null | undefined }): boolean {
  return p.ParcelBuildingValue != null && Number(p.ParcelBuildingValue) > 0;
}

/** Road walk order: odd numbers ascending (up one side), then even numbers descending (back down the other). */
export function orderRoad<T extends { house: number | null; pin: string }>(list: T[]): T[] {
  const odd = list.filter((p) => p.house != null && p.house % 2 === 1).sort((a, b) => a.house! - b.house!);
  const even = list.filter((p) => p.house != null && p.house % 2 === 0).sort((a, b) => b.house! - a.house!);
  const none = list.filter((p) => p.house == null).sort((a, b) => a.pin.localeCompare(b.pin));
  return [...odd, ...even, ...none];
}

const mid = (ps: SweepParcel[]) => {
  const g = ps.filter((p) => p.lat != null && p.lng != null);
  if (!g.length) return null;
  return { lat: g.reduce((s, p) => s + p.lat!, 0) / g.length, lng: g.reduce((s, p) => s + p.lng!, 0) / g.length };
};

/** Plans road order through the neighborhood by nearest next road, starting from `start` (or the first road). */
export function planRoads(parcels: SweepParcel[], start?: { lat: number; lng: number } | null): string[] {
  const roads = [...new Set(parcels.map((p) => p.street))];
  const centers = new Map(roads.map((r) => [r, mid(parcels.filter((p) => p.street === r))]));
  const out: string[] = [];
  let here = start ?? centers.get(roads[0]!) ?? null;
  const left = new Set(roads);
  while (left.size) {
    let best: string | null = null, bd = Infinity;
    for (const r of left) {
      const c = centers.get(r);
      const d = c && here ? distanceFt(here, c) : Infinity;
      if (best === null || d < bd) { best = r; bd = d; }
    }
    out.push(best!); left.delete(best!);
    here = centers.get(best!) ?? here;
  }
  return out;
}

/** Full walk order: roads in the given order, each road odds-ascending then evens-descending. */
export function sweepOrder(parcels: SweepParcel[], roads: string[], routePins?: string[]): SweepParcel[] {
  const ordinary = uniqueSweepParcels(roads.flatMap((r) => orderRoad(parcels.filter((p) => p.street === r && p.included))));
  if (!routePins) return ordinary;
  const byPin = new Map(ordinary.map((p) => [p.pin, p]));
  const planned: SweepParcel[] = [];
  for (const pin of routePins) {
    const p = byPin.get(pin);
    if (p) { planned.push(p); byPin.delete(pin); }
  }
  return [...planned, ...ordinary.filter((p) => byPin.has(p.pin))];
}

export function distanceFt(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 20902231, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function bearingDeg(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180;
  const y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
}

const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
/** CSV of only the parcels marked changed. */
export function changedCsv(sweep: Sweep): string {
  const rows = sweepOrder(sweep.parcels, sweep.roads, sweep.routePins).filter((p) => p.status === "changed");
  const head = ["Neighborhood", "PIN", "Address", "Owner", "Note", "Reviewed"];
  return [head, ...rows.map((p) => [sweep.name, p.pin, p.address, p.owner, p.note, p.reviewedAt])].map((r) => r.map(csvCell).join(",")).join("\n");
}

const key = (uid: string) => `reval-sweeps:${uid}`;
export function loadSweeps(uid: string): Sweep[] {
  try { return JSON.parse(localStorage.getItem(key(uid)) || "[]") as Sweep[]; } catch { return []; }
}
export function saveSweeps(uid: string, sweeps: Sweep[]) {
  localStorage.setItem(key(uid), JSON.stringify(sweeps));
}
