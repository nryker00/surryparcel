import { createFileRoute } from "@tanstack/react-router";

// Read-only relay for Surry County's public ArcGIS query endpoints, used when a
// browser can't reach the county server directly (firewalls, flaky networks).
const TARGETS: Record<string, string> = {
  parcels: "https://gis.co.surry.nc.us/arcgis/rest/services/Parcels/MapServer/0/query",
  structures: "https://gis.co.surry.nc.us/arcgis/rest/services/Website_Map/MapServer/1/query",
  voting: "https://gis.co.surry.nc.us/arcgis/rest/services/VotingDistricts/MapServer/0/query",
  zoning_county: "https://gis.co.surry.nc.us/arcgis/rest/services/Website_Map/MapServer/52/query",
  zoning_muni: "https://gis.co.surry.nc.us/arcgis/rest/services/Website_Map/MapServer/51/query",
  roads: "https://gis.co.surry.nc.us/arcgis/rest/services/Website_Map/MapServer/7/query",
};

export const Route = createFileRoute("/api/public/county-gis")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const target = TARGETS[url.searchParams.get("layer") ?? ""];
        if (!target) return new Response("Unknown layer", { status: 400 });
        url.searchParams.delete("layer");
        const res = await fetch(`${target}?${url.searchParams.toString()}`);
        return new Response(await res.text(), {
          status: res.status,
          headers: { "content-type": res.headers.get("content-type") ?? "application/json", "cache-control": "public, max-age=300" },
        });
      },
    },
  },
});
