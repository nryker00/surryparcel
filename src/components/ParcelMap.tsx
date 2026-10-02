import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { featureCenter, parcelAtPoint, parcelsInBounds, structuresInBounds, SURRY_CENTER, type ParcelFeature } from "@/lib/parcels";
import type { ParcelNote } from "@/lib/notes";

const MIN_PARCEL_ZOOM = 16;

type Props = {
  notes: ParcelNote[];
  selected: ParcelFeature | null;
  onSelect: (f: ParcelFeature | null) => void;
};

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function ParcelMap({ notes, selected, onSelect }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const LRef = useRef<typeof Leaflet | null>(null);
  const parcelLayer = useRef<Leaflet.GeoJSON | null>(null);
  const selectedLayer = useRef<Leaflet.GeoJSON | null>(null);
  const structureLayer = useRef<Leaflet.LayerGroup | null>(null);
  const noteLayer = useRef<Leaflet.LayerGroup | null>(null);
  const gpsMarker = useRef<Leaflet.Marker | null>(null);
  const notedIds = useRef<Set<string>>(new Set());
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [ready, setReady] = useState(false);
  const [zoomHint, setZoomHint] = useState(false);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);

  const styleParcel = (id: string) =>
    notedIds.current.has(id)
      ? { color: cssVar("--parcel-noted"), weight: 2, fillColor: cssVar("--parcel-noted"), fillOpacity: 0.25 }
      : { color: cssVar("--parcel-line"), weight: 1.2, fillOpacity: 0 };

  // Init map once
  useEffect(() => {
    let cancelled = false;
    let reqId = 0;
    let sReq = 0;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current) return;
      LRef.current = L;
      const map = L.map(el.current, { zoomControl: false }).setView(SURRY_CENTER, 11);
      mapRef.current = map;
      L.control.zoom({ position: "bottomright" }).addTo(map);
      const esri = (name: string) =>
        L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${name}/MapServer/tile/{z}/{y}/{x}`, {
          maxZoom: 20,
          maxNativeZoom: 19,
          attribution: "Esri · Surry County GIS",
        });
      const sat = esri("World_Imagery").addTo(map);
      const labels = esri("Reference/World_Boundaries_and_Places");
      const structures = L.layerGroup();
      structureLayer.current = structures;
      const pinLabels = L.layerGroup();
      let lastFeats: ParcelFeature[] = [];
      const drawPins = () => {
        pinLabels.clearLayers();
        if (!map.hasLayer(pinLabels)) return;
        for (const f of lastFeats) {
          const pin = (f.properties as any)?.Parcel;
          const c = featureCenter(f);
          if (!pin || !c) continue;
          L.marker(c as any, {
            interactive: false,
            icon: L.divIcon({ className: "parcel-pin-label", html: `<span>${String(pin)}</span>`, iconSize: [0, 0] }),
          }).addTo(pinLabels);
        }
      };
      L.control
        .layers(
          { Satellite: sat, Street: esri("World_Street_Map"), Topographic: esri("World_Topo_Map") },
          { "Parcel numbers": pinLabels, "Structure addresses": structures, "Place labels": labels },
          { position: "topright" },
        )
        .addTo(map);
      map.on("overlayadd", (e: any) => e.layer === pinLabels && drawPins());

      parcelLayer.current = L.geoJSON(undefined, {
        interactive: false,
        style: (f) => styleParcel((f?.properties as any)?.Parcel),
      }).addTo(map);
      noteLayer.current = L.layerGroup().addTo(map);

      const load = async () => {
        const z = map.getZoom();
        setZoomHint(z < MIN_PARCEL_ZOOM);
        if (z < MIN_PARCEL_ZOOM) {
          parcelLayer.current?.clearLayers();
          lastFeats = [];
          pinLabels.clearLayers();
          return;
        }
        const b = map.getBounds();
        const id = ++reqId;
        setLoading(true);
        try {
          const feats = await parcelsInBounds(b.getWest(), b.getSouth(), b.getEast(), b.getNorth());
          if (id !== reqId) return;
          parcelLayer.current?.clearLayers();
          parcelLayer.current?.addData({ type: "FeatureCollection", features: feats } as any);
          lastFeats = feats;
          drawPins();
        } catch {
          toast.error("Couldn't load parcels from the county right now.");
        } finally {
          if (id === reqId) setLoading(false);
        }
      };
      const loadStructures = async () => {
        if (!map.hasLayer(structures)) return;
        structures.clearLayers();
        if (map.getZoom() < MIN_PARCEL_ZOOM) return;
        const b = map.getBounds();
        const id = ++sReq;
        try {
          const feats = await structuresInBounds(b.getWest(), b.getSouth(), b.getEast(), b.getNorth());
          if (id !== sReq) return;
          structures.clearLayers();
          const showLabels = map.getZoom() >= 18;
          for (const f of feats) {
            const [lng, lat] = f.geometry.coordinates;
            const m = L.circleMarker([lat, lng], {
              radius: 4,
              color: cssVar("--card"),
              weight: 1.5,
              fillColor: cssVar("--gps"),
              fillOpacity: 1,
              interactive: false,
            });
            const label = showLabels ? f.properties.ADDRESS : f.properties.HOUSE_NO;
            if (label) m.bindTooltip(String(label), { permanent: true, direction: "top", className: "structure-label", offset: [0, -4] });
            m.addTo(structures);
          }
        } catch {
          toast.error("Couldn't load structure addresses.");
        }
      };
      map.on("moveend", loadStructures);
      map.on("overlayadd", (e: any) => e.layer === structures && loadStructures());
      map.on("moveend", load);
      map.on("click", async (e) => {
        try {
          const f = await parcelAtPoint(e.latlng.lat, e.latlng.lng);
          onSelectRef.current(f);
          if (!f) toast("No parcel found here.");
        } catch {
          toast.error("Couldn't reach county GIS.");
        }
      });
      load();
      setReady(true);
      locate(true);
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Noted parcels: markers + highlight
  useEffect(() => {
    const L = LRef.current;
    if (!ready || !L) return;
    notedIds.current = new Set(notes.map((n) => n.parcel_id));
    parcelLayer.current?.setStyle((f) => styleParcel((f?.properties as any)?.Parcel));
    noteLayer.current?.clearLayers();
    const seen = new Set<string>();
    for (const n of notes) {
      if (seen.has(n.parcel_id) || n.lat == null || n.lng == null) continue;
      seen.add(n.parcel_id);
      L.circleMarker([n.lat, n.lng], {
        radius: 6,
        color: cssVar("--card"),
        weight: 2,
        fillColor: cssVar("--parcel-noted"),
        fillOpacity: 1,
        interactive: false,
      }).addTo(noteLayer.current!);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, ready]);

  // Selected parcel outline + zoom
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    selectedLayer.current?.remove();
    selectedLayer.current = null;
    if (!selected?.geometry) return;
    selectedLayer.current = L.geoJSON(selected as any, {
      interactive: false,
      style: { color: cssVar("--parcel-selected"), weight: 3, fillColor: cssVar("--parcel-selected"), fillOpacity: 0.15 },
    }).addTo(map);
    const bounds = selectedLayer.current.getBounds();
    if (!map.getBounds().contains(bounds) || map.getZoom() < MIN_PARCEL_ZOOM) {
      map.fitBounds(bounds, { maxZoom: 18, padding: [40, 40] });
    }
  }, [selected, ready]);

  function locate(silent = false) {
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map || !navigator.geolocation) {
      if (!silent) toast.error("Location isn't available on this device.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const ll: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        const icon = L.divIcon({ className: "", html: '<div class="gps-dot"></div>', iconSize: [18, 18] });
        if (gpsMarker.current) gpsMarker.current.setLatLng(ll);
        else gpsMarker.current = L.marker(ll, { icon, interactive: false }).addTo(map);
        map.flyTo(ll, 17);
      },
      (err) => {
        setLocating(false);
        if (!silent) toast.error(err.code === 1 ? "Location permission was denied." : "Couldn't get your location.");
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  return (
    <div className="relative h-full w-full">
      <div ref={el} className="h-full w-full" />
      <div className="pointer-events-none absolute inset-x-0 top-3 z-[500] flex justify-center">
        {zoomHint && (
          <div className="rounded-full bg-ink/85 px-3 py-1 text-xs font-medium text-ink-foreground">
            Zoom in to see parcel lines — or tap anywhere to select a parcel
          </div>
        )}
        {loading && !zoomHint && (
          <div className="flex items-center gap-1.5 rounded-full bg-ink/85 px-3 py-1 text-xs text-ink-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Loading parcels
          </div>
        )}
      </div>
      <Button
        size="icon"
        onClick={() => locate(false)}
        aria-label="Zoom to my location"
        className="absolute bottom-24 right-2.5 z-[500] h-11 w-11 rounded-full shadow-panel"
      >
        {locating ? <Loader2 className="h-5 w-5 animate-spin" /> : <LocateFixed className="h-5 w-5" />}
      </Button>
    </div>
  );
}

export { featureCenter };
