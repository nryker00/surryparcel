// Surry County, NC public parcel service (ArcGIS REST). Returns GeoJSON in WGS84.
export const PARCEL_QUERY_URL =
  "https://gis.co.surry.nc.us/arcgis/rest/services/Parcels/MapServer/0/query";
export const COUNTY_RECORD_SEARCH_URL = "https://gis.co.surry.nc.us/ITSPublic/RealEstateSearch";
export const COUNTY_TAX_BILL_URL = "https://gis.co.surry.nc.us/ITSPublic/TaxBillSearch";
export const SURRY_CENTER: [number, number] = [36.41, -80.69];

export type ParcelProps = {
  OBJECTID: number;
  Parcel: string;
  Calculated_Acreage?: number | null;
  Name1?: string | null;
  Name2?: string | null;
  Address1?: string | null;
  Address2?: string | null;
  City?: string | null;
  State?: string | null;
  ZipCode?: string | null;
  TotalAssessedValue?: number | null;
  HouseNumber?: number | null;
  StreetDirection?: string | null;
  StreetName?: string | null;
  StreetType?: string | null;
  StreetSuffix?: string | null;
  ParcelLandValue?: number | null;
  ParcelBuildingValue?: number | null;
  ParcelObxfValue?: number | null;
  DeedBook?: string | null;
  DeedPage?: string | null;
  Township?: string | null;
};

export type ParcelFeature = {
  type: "Feature";
  id?: number;
  geometry: { type: "Polygon" | "MultiPolygon"; coordinates: any } | null;
  properties: ParcelProps;
};

// Try the county server directly; if the browser can't reach it, relay through our own server.
export type CountyLayer = "parcels" | "structures" | "voting" | "zoning_county" | "zoning_muni" | "roads";
export async function countyFetch(directUrl: string, layer: CountyLayer, qs: string): Promise<Response> {
  try {
    const r = await fetch(`${directUrl}?${qs}`);
    if (r.ok) return r;
  } catch {
    // fall through to relay
  }
  return fetch(`/api/public/county-gis?layer=${layer}&${qs}`);
}

type FC = { type: "FeatureCollection"; features: ParcelFeature[] };

// In-memory cache: repeat views (panning back, zooming in/out, reselecting) skip the county server.
const CACHE_TTL = 10 * 60e3;
const CACHE_MAX = 150;
const cache = new Map<string, { at: number; p: Promise<ParcelFeature[]> }>();

function query(params: Record<string, string>): Promise<ParcelFeature[]> {
  const key = JSON.stringify(params);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) {
    cache.delete(key);
    cache.set(key, hit); // mark as recently used
    return hit.p;
  }
  const p = fetchQuery(params);
  cache.set(key, { at: Date.now(), p });
  p.catch(() => cache.delete(key));
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return p;
}

async function fetchQuery(params: Record<string, string>): Promise<ParcelFeature[]> {
  const sp = new URLSearchParams({ outSR: "4326", f: "geojson", ...params });
  let res = await countyFetch(PARCEL_QUERY_URL, "parcels", sp.toString());
  if (!res.ok && (res.status === 414 || res.status === 400)) {
    // URL too long for the county server — retry as a POST body.
    res = await fetch(PARCEL_QUERY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: sp.toString(),
    });
  }
  if (!res.ok) throw new Error(`County GIS request failed (${res.status})`);
  const json = (await res.json()) as FC & { error?: { message: string } };
  if (json.error) throw new Error(json.error.message);
  return json.features ?? [];
}

export function parcelsInBounds(w: number, s: number, e: number, n: number) {
  // Snap outward to a ~200 m grid so small pans and zoom back-and-forth reuse cached results.
  const g = 0.002, f = (v: number) => (Math.floor(v / g) * g).toFixed(3), c = (v: number) => (Math.ceil(v / g) * g).toFixed(3);
  return query({
    where: "1=1",
    geometry: `${f(w)},${f(s)},${c(e)},${c(n)}`,
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "OBJECTID,Parcel",
    resultRecordCount: "1000",
  });
}

export async function parcelAtPoint(lat: number, lng: number) {
  const f = await query({
    where: "1=1",
    geometry: `${lng},${lat}`,
    geometryType: "esriGeometryPoint",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "*",
  });
  return f[0] ?? null;
}

const esc = (s: string) => s.replace(/'/g, "''").toUpperCase();

export async function parcelById(pin: string) {
  const f = await query({ where: `Parcel = '${esc(pin)}'`, outFields: "*" });
  return f[0] ?? null;
}

export async function parcelsByIds(pins: string[], outFields = "OBJECTID,Parcel") {
  // Batches of 40 keep the GET URL under the county server's ~1000-char limit; 6 batches run at once.
  const batches: string[][] = [];
  for (let i = 0; i < pins.length; i += 40) batches.push(pins.slice(i, i + 40));
  const out: ParcelFeature[] = [];
  let next = 0;
  const worker = async () => {
    while (next < batches.length) {
      const list = batches[next++]!.map((p) => `'${esc(p)}'`).join(",");
      out.push(...(await query({ where: `Parcel IN (${list})`, outFields })));
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, batches.length) }, worker));
  return out;
}

/** Every parcel addressed on a road (name prefix match), for neighborhood reval sweeps. */
export function parcelsOnStreet(name: string) {
  const t = esc(name.trim().replace(/\s+(RD|ROAD|ST|STREET|DR|DRIVE|LN|LANE|AVE|AVENUE|CT|COURT|CIR|CIRCLE|TRL|TRAIL|WAY|PL|HWY)\.?$/i, "")).replace(/\s+/g, " ");
  if (!t) return Promise.resolve([] as ParcelFeature[]);
  return query({ where: `UPPER(StreetName) = '${t}'`, outFields: "*", resultRecordCount: "2000" });
}

export function searchParcels(q: string) {
  const t = q.trim();
  if (!t) return Promise.resolve([]);
  const m = t.match(/^(\d+)\s+(.+)$/);
  let where: string;
  if (m) {
    where = `HouseNumber = ${Number(m[1])} AND UPPER(StreetName) LIKE '${esc(m[2] ?? "").split(" ")[0] ?? ""}%'`;
  } else if (/^\d{4,}$/.test(t)) {
    where = `Parcel LIKE '${esc(t)}%'`;
  } else {
    where = `UPPER(Name1) LIKE '%${esc(t)}%' OR UPPER(Name2) LIKE '%${esc(t)}%' OR UPPER(StreetName) LIKE '${esc(t)}%'`;
  }
  return query({ where, outFields: "*", resultRecordCount: "12", orderByFields: "Name1" });
}

export function propertyAddress(p: ParcelProps) {
  const parts = [p.HouseNumber, p.StreetDirection, p.StreetName, p.StreetType, p.StreetSuffix]
    .filter((x) => x !== null && x !== undefined && String(x).trim() !== "")
    .join(" ");
  return parts || null;
}

export function mailingAddress(p: ParcelProps) {
  const line2 = [p.City, p.State, p.ZipCode].filter(Boolean).join(" ");
  return [p.Address1, p.Address2, line2].filter((x) => x && String(x).trim()).join(", ") || null;
}

export function featureCenter(f: ParcelFeature): [number, number] | null {
  if (!f.geometry) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const walk = (c: any) => {
    if (typeof c[0] === "number") {
      minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]);
      minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]);
    } else c.forEach(walk);
  };
  walk(f.geometry.coordinates);
  return [(minY + maxY) / 2, (minX + maxX) / 2];
}

export const money = (n?: number | null) =>
  n == null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

// Surry County appraisal (property record) card
// Served via our relay (source: gis.co.surry.nc.us/itspublic/AppraisalCard.aspx?id=)
export const recordCardUrl = (pin: string) => `/api/public/record-card?id=${encodeURIComponent(pin)}`;

// Structure address points (county Website_Map layer 1)
const STRUCTURE_QUERY_URL = "https://gis.co.surry.nc.us/arcgis/rest/services/Website_Map/MapServer/1/query";
export type StructureFeature = {
  type: "Feature";
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: { ADDRESS?: string | null; HOUSE_NO?: string | null; BNAME?: string | null; PARCELID?: string | null };
};
export async function structuresInBounds(w: number, s: number, e: number, n: number): Promise<StructureFeature[]> {
  const params = new URLSearchParams({
    where: "1=1",
    geometry: `${w},${s},${e},${n}`,
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    outSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "ADDRESS,HOUSE_NO,BNAME,PARCELID",
    resultRecordCount: "1500",
    f: "geojson",
  });
  const r = await countyFetch(STRUCTURE_QUERY_URL, "structures", params.toString());
  if (!r.ok) throw new Error("structures");
  const j = await r.json();
  return j.features ?? [];
}

// Overlay layers: voting districts, zoning (county + municipal), vacant parcels
const GIS = "https://gis.co.surry.nc.us/arcgis/rest/services";
const OVERLAY_URLS = {
  voting: `${GIS}/VotingDistricts/MapServer/0/query`,
  zoning_county: `${GIS}/Website_Map/MapServer/52/query`,
  zoning_muni: `${GIS}/Website_Map/MapServer/51/query`,
} as const;
export type GenericFeature = { type: "Feature"; geometry: any; properties: any };

async function overlayQuery(layer: CountyLayer, url: string, params: Record<string, string>): Promise<GenericFeature[]> {
  const sp = new URLSearchParams({ outSR: "4326", f: "geojson", where: "1=1", outFields: "*", ...params });
  const r = await countyFetch(url, layer, sp.toString());
  if (!r.ok) throw new Error(layer);
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.features ?? [];
}
const envelope = (w: number, s: number, e: number, n: number) => ({
  geometry: `${w},${s},${e},${n}`,
  geometryType: "esriGeometryEnvelope",
  inSR: "4326",
  spatialRel: "esriSpatialRelIntersects",
});

export function votingDistricts() {
  return overlayQuery("voting", OVERLAY_URLS.voting, { maxAllowableOffset: "0.0002" });
}

export async function zoningInBounds(w: number, s: number, e: number, n: number, offset: number) {
  const p = { ...envelope(w, s, e, n), maxAllowableOffset: String(offset), resultRecordCount: "2000" };
  const [c, m] = await Promise.all([
    overlayQuery("zoning_county", OVERLAY_URLS.zoning_county, p),
    overlayQuery("zoning_muni", OVERLAY_URLS.zoning_muni, p).catch(() => []),
  ]);
  return [...c, ...m];
}

export function vacantParcelsInBounds(w: number, s: number, e: number, n: number) {
  return overlayQuery("parcels", PARCEL_QUERY_URL, {
    ...envelope(w, s, e, n),
    where: "ParcelBuildingValue = 0 OR ParcelBuildingValue IS NULL",
    outFields: "OBJECTID,Parcel",
    resultRecordCount: "1000",
  });
}

export function zoningCode(p: any): string {
  const v = p?.ZONING ?? p?.DISTRICT ?? "";
  return String(v).trim();
}
