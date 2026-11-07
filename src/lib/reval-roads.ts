import { countyFetch } from "./parcels";
import type { SweepParcel } from "./reval";
import { connectedRoute, type RoadFeature } from "./reval-routing";

export async function planConnectedRoute(parcels: SweepParcel[], start?: { lat: number; lng: number } | null) {
  const located = parcels.filter((p) => p.included && p.lat != null && p.lng != null);
  if (!located.length) throw new Error("No included properties have map locations.");
  const west = Math.min(...located.map((p) => p.lng ?? 0)) - .015;
  const east = Math.max(...located.map((p) => p.lng ?? 0)) + .015;
  const south = Math.min(...located.map((p) => p.lat ?? 0)) - .015;
  const north = Math.max(...located.map((p) => p.lat ?? 0)) + .015;
  const features: RoadFeature[] = [];
  for (let offset = 0; ; offset += 1000) {
    const params = new URLSearchParams({ f: "geojson", outSR: "4326", inSR: "4326", where: "1=1", geometry: `${west},${south},${east},${north}`, geometryType: "esriGeometryEnvelope", spatialRel: "esriSpatialRelIntersects", outFields: "STREET,ONEWAY", orderByFields: "OBJECTID", resultRecordCount: "1000", resultOffset: String(offset) });
    const res = await countyFetch("https://gis.co.surry.nc.us/arcgis/rest/services/Website_Map/MapServer/7/query", "roads", params.toString());
    if (!res.ok) throw new Error("Couldn't load county road connections. Try planning again later.");
    const data = await res.json() as { features?: RoadFeature[]; error?: unknown; exceededTransferLimit?: boolean };
    if (data.error) throw new Error("County road connections are unavailable.");
    features.push(...(data.features ?? []));
    if (!data.exceededTransferLimit && (data.features?.length ?? 0) < 1000) break;
    if (offset >= 19000) throw new Error("This sweep covers too many roads. Split it into smaller neighborhoods.");
  }
  return connectedRoute(parcels, features, start);
}