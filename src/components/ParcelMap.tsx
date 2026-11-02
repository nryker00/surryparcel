import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, Loader2, Maximize2, Minus, Plus, Ruler, ScanEye, Undo2, X } from "lucide-react";
import { PenInspection } from "@/components/PenInspection";
import { RecordCardViewer } from "@/components/RecordCardViewer";
import { fieldHaptic } from "@/lib/haptics";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
const debounce = (fn: () => void, ms: number) => { let t: ReturnType<typeof setTimeout> | undefined; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };
import { featureCenter, parcelAtPoint, parcelsByIds, parcelsInBounds, structuresInBounds, SURRY_CENTER, vacantParcelsInBounds, votingDistricts, zoningCode, zoningInBounds, type ParcelFeature } from "@/lib/parcels";
import type { ParcelNote } from "@/lib/notes";

const MIN_PARCEL_ZOOM = 16;

type Props = {
  notes: ParcelNote[];
  selected: ParcelFeature | null;
  onSelect: (f: ParcelFeature | null) => void;
  launchLocate?: boolean;
};

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function ParcelMap({ notes, selected, onSelect, launchLocate = false }: Props) {
  const launchUsed = useRef(false);
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const LRef = useRef<typeof Leaflet | null>(null);
  const parcelLayer = useRef<Leaflet.GeoJSON | null>(null);
  const selectedLayer = useRef<Leaflet.GeoJSON | null>(null);
  const structureLayer = useRef<Leaflet.LayerGroup | null>(null);
  const noteLayer = useRef<Leaflet.LayerGroup | null>(null);
  const gpsMarker = useRef<Leaflet.Marker | null>(null);
  const countyBounds = useRef<Leaflet.LatLngBounds | null>(null);
  const notedIds = useRef<Set<string>>(new Set());
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const [ready, setReady] = useState(false);
  const [zoomHint, setZoomHint] = useState(false);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [airInspection, setAirInspection] = useState(true);
  const [peekPin, setPeekPin] = useState<string | null>(null);
  const [measure, setMeasure] = useState<"off" | "distance" | "area">("off");
  const [pts, setPts] = useState<[number, number][]>([]);
  const measureRef = useRef(measure);
  measureRef.current = measure;
  const measureLayer = useRef<Leaflet.LayerGroup | null>(null);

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
      let hasNavigated = false;
      map.on("movestart", () => { hasNavigated = true; });
      const esri = (name: string) =>
        L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${name}/MapServer/tile/{z}/{y}/{x}`, {
          maxZoom: 20,
          maxNativeZoom: 19,
          attribution: "Esri · Surry County GIS",
        });
      const sat = esri("World_Imagery").addTo(map);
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
      // Overlay layers
      const zoningPalette = ["#e11d48", "#2563eb", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#ca8a04", "#db2777", "#4f46e5", "#65a30d"];
      const zoneColor = (code: string) => {
        let h = 0;
        for (const ch of code) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
        return zoningPalette[h % zoningPalette.length]!;
      };
      const zoning = L.geoJSON(undefined, {
        style: (f) => {
          const c = zoneColor(zoningCode((f?.properties as any) ?? {}));
          return { color: c, weight: 1.5, fillColor: c, fillOpacity: 0.22 };
        },
        onEachFeature: (f, layer) => {
          const p: any = f.properties ?? {};
          const name = p.ZONING_NAME ?? p["ZONING NAME"] ?? p.ZONING_NAM ?? "";
          const muni = p.MUNICIPALITY ? ` · ${p.MUNICIPALITY}` : "";
          layer.bindTooltip(`${zoningCode(p) || "Zoning"}${name ? ` — ${name}` : ""}${muni}`, { sticky: true });
        },
      });
      const voting = L.geoJSON(undefined, {
        interactive: false,
        style: { color: "#7c3aed", weight: 2.5, fillOpacity: 0, dashArray: "4 4" },
      });
      const votingLabels = L.layerGroup();
      const vacant = L.geoJSON(undefined, {
        interactive: false,
        style: { color: "#d97706", weight: 1.5, fillColor: "#f59e0b", fillOpacity: 0.35 },
      });
      const votingGroup = L.layerGroup([voting, votingLabels]);
      let votingLoaded = false;
      const loadVoting = async () => {
        if (votingLoaded) return;
        try {
          const feats = await votingDistricts();
          voting.addData({ type: "FeatureCollection", features: feats } as any);
          for (const f of feats) {
            const c = featureCenter(f as any);
            const name = f.properties.PRECINCT_N;
            if (!c || !name) continue;
            L.marker(c as any, {
              interactive: false,
              icon: L.divIcon({ className: "voting-label", html: `<span>${String(name)}</span>`, iconSize: [0, 0] }),
            }).addTo(votingLabels);
          }
          votingLoaded = true;
        } catch {
          toast.error("Couldn't load voting districts.");
        }
      };
      let zReq = 0;
      const loadZoning = async () => {
        if (!map.hasLayer(zoning)) return;
        const b = map.getBounds();
        const z = map.getZoom();
        const offset = z >= 16 ? 0.00001 : z >= 14 ? 0.00005 : 0.0002;
        const id = ++zReq;
        try {
          const feats = await zoningInBounds(b.getWest(), b.getSouth(), b.getEast(), b.getNorth(), offset);
          if (id !== zReq) return;
          zoning.clearLayers();
          zoning.addData({ type: "FeatureCollection", features: feats } as any);
          zoning.bringToBack();
        } catch {
          toast.error("Couldn't load zoning.");
        }
      };
      let vReq = 0;
      const loadVacant = async () => {
        if (!map.hasLayer(vacant)) return;
        if (map.getZoom() < 15) { vacant.clearLayers(); return; }
        const b = map.getBounds();
        const id = ++vReq;
        try {
          const feats = await vacantParcelsInBounds(b.getWest(), b.getSouth(), b.getEast(), b.getNorth());
          if (id !== vReq) return;
          vacant.clearLayers();
          vacant.addData({ type: "FeatureCollection", features: feats } as any);
        } catch {
          toast.error("Couldn't load vacant parcels.");
        }
      };
      map.on("moveend", debounce(loadZoning, 300));
      map.on("moveend", debounce(loadVacant, 300));
      map.on("overlayadd", (e: any) => {
        if (e.layer === zoning) loadZoning();
        if (e.layer === vacant) {
          if (map.getZoom() < 15) toast("Zoom in closer to see vacant parcels.");
          loadVacant();
        }
        if (e.layer === votingGroup) loadVoting();
        if (e.layer === uc) loadUc();
      });

      // Under construction: parcels from the uploaded UC CSV list.
      const uc = L.geoJSON(undefined, {
        style: { className: "uc-parcel", color: "#b91c1c", weight: 2, fillColor: "#ef4444", fillOpacity: 0.4 },
        onEachFeature: (f: any, lyr: any) => lyr.bindTooltip(`Under construction · ${f.properties.Parcel}${f.properties.__detail ? `<br><small>${String(f.properties.__detail).replace(/</g, "&lt;")}</small>` : ""}`, { sticky: true }),
      });
      let ucLoadedAt = 0;
      const loadUc = async () => {
        if (Date.now() - ucLoadedAt < 10 * 60e3) return;
        try {
          const { supabase } = await import("@/integrations/supabase/client");
          const { data, error } = await supabase.from("uc_scan").select("parcel_id, uc_detail").eq("is_uc", true).limit(5000);
          if (error) throw error;
          const detail = new Map((data ?? []).map((r) => [r.parcel_id, r.uc_detail]));
          const feats = await parcelsByIds([...detail.keys()]);
          for (const f of feats) (f.properties as any).__detail = detail.get(f.properties.Parcel);
          uc.clearLayers();
          uc.addData({ type: "FeatureCollection", features: feats } as any);
          ucLoadedAt = Date.now();
          toast(feats.length ? `${feats.length} parcels under construction` : "No under-construction list uploaded yet.");
        } catch {
          toast.error("Couldn't load under-construction parcels.");
        }
      };
      window.addEventListener("uc-updated", () => {
        ucLoadedAt = 0;
        if (map.hasLayer(uc)) loadUc();
      });

      const layersCtl = L.control
        .layers(
          { Satellite: sat, Street: esri("World_Street_Map"), Topographic: esri("World_Topo_Map") },
          {
            "Parcel numbers": pinLabels,
            "Under construction": uc,
            "Vacant parcels": vacant,
            "Structure addresses": structures,
            Zoning: zoning,
            "Voting districts": votingGroup,
          },
          { position: "topright" },
        );
      layersCtl.addTo(map);
      const overlays = [pinLabels, uc, vacant, structures, zoning, votingGroup];
      const toggle = layersCtl.getContainer()?.querySelector(".leaflet-control-layers-toggle") as HTMLElement | null;
      const updateBadge = () => {
        const n = overlays.filter((l) => map.hasLayer(l)).length;
        if (toggle) toggle.dataset["count"] = n ? String(n) : "";
      };
      map.on("overlayadd overlayremove", updateBadge);
      map.on("overlayadd", (e: any) => e.layer === pinLabels && drawPins());

      fetch("/surry-boundary.geojson")
        .then((r) => r.json())
        .then((gj) => {
          if (cancelled) return;
          const boundary = L.geoJSON(gj, {
            interactive: false,
            style: { color: "#f5b301", weight: 3, opacity: 0.95, fill: false, dashArray: "8 6" },
          }).addTo(map);
          countyBounds.current = boundary.getBounds();
          if (!hasNavigated && !selectedRef.current) {
            // Phones open on a slightly tighter view of the county.
            const tight = window.matchMedia("(max-width: 767px)").matches;
            const fit = tight ? boundary.getBounds().pad(-0.25) : boundary.getBounds();
            map.fitBounds(fit, { padding: [24, 24] });
          }
        })
        .catch(() => {});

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
      map.on("moveend", debounce(loadStructures, 300));
      map.on("overlayadd", (e: any) => e.layer === structures && loadStructures());
      map.on("moveend", debounce(load, 300));
      measureLayer.current = L.layerGroup().addTo(map);
      // Tap-and-hold (touch) or right-click: preview the record card without changing selection.
      map.on("contextmenu", async (e: any) => {
        e.originalEvent?.preventDefault?.();
        if (measureRef.current !== "off") return;
        fieldHaptic("select");
        try {
          const f = await parcelAtPoint(e.latlng.lat, e.latlng.lng);
          const pin = (f?.properties as any)?.Parcel;
          if (pin) setPeekPin(String(pin));
          else toast("No parcel found here.");
        } catch {
          toast.error("Couldn't reach county GIS.");
        }
      });
      map.on("click", async (e) => {
        if (measureRef.current !== "off") {
          setPts((p) => [...p, [e.latlng.lat, e.latlng.lng]]);
          return;
        }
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

  // Draw measurement
  useEffect(() => {
    const L = LRef.current;
    const g = measureLayer.current;
    if (!ready || !L || !g) return;
    g.clearLayers();
    if (measure === "off") return;
    const color = cssVar("--accent");
    if (measure === "area" && pts.length >= 3) L.polygon(pts, { color, weight: 3, fillOpacity: 0.2, interactive: false }).addTo(g);
    else if (pts.length >= 2) L.polyline(pts, { color, weight: 3, dashArray: "6 6", interactive: false }).addTo(g);
    pts.forEach((p) => L.circleMarker(p, { radius: 5, color: cssVar("--card"), weight: 2, fillColor: color, fillOpacity: 1, interactive: false }).addTo(g));
  }, [pts, measure, ready]);

  const map0 = mapRef.current;
  let lengthFt = 0;
  if (map0) for (let i = 1; i < pts.length; i++) lengthFt += map0.distance(pts[i - 1]!, pts[i]!) * 3.28084;
  const closeFt = map0 && measure === "area" && pts.length >= 3 ? map0.distance(pts[pts.length - 1]!, pts[0]!) * 3.28084 : 0;
  const areaSqFt = measure === "area" && pts.length >= 3 ? polygonAreaM2(pts) * 10.7639 : 0;
  const fmtFt = (ft: number) => (ft >= 5280 ? `${(ft / 5280).toFixed(2)} mi` : `${Math.round(ft).toLocaleString()} ft`);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && measureRef.current !== "off") { setMeasure("off"); setPts([]); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  useEffect(() => {
    if (!ready || !launchLocate || launchUsed.current) return;
    launchUsed.current = true;
    locate(false);
    // Locate reads the initialized map refs; only the launch signal triggers it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, launchLocate]);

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
      {ready && mapRef.current && LRef.current && <PenInspection map={mapRef.current} L={LRef.current} enabled={airInspection && measure === "off"} />}
      {peekPin && <RecordCardViewer pin={peekPin} open onOpenChange={(v) => !v && setPeekPin(null)} />}
      <div className="pointer-events-none absolute inset-x-0 top-[3.75rem] z-[500] flex justify-center">
        {zoomHint && !selected && (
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
      {measure !== "off" && (
        <div className="absolute bottom-6 left-1/2 z-[650] w-[min(92%,380px)] -translate-x-1/2 rounded-xl border bg-card p-3 shadow-panel">
          <div className="flex items-center justify-between gap-2">
            <div className="flex rounded-md border p-0.5 text-xs font-semibold">
              {(["distance", "area"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMeasure(m)}
                  className={`rounded px-2.5 py-1 capitalize ${measure === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="flex gap-1">
              <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Undo point" disabled={!pts.length} onClick={() => setPts((p) => p.slice(0, -1))}>
                <Undo2 className="h-4 w-4" />
              </Button>
              <Button size="sm" variant="ghost" className="h-8" disabled={!pts.length} onClick={() => setPts([])}>Clear</Button>
              <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Close measuring" onClick={() => { setMeasure("off"); setPts([]); }}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="mt-2 font-mono text-sm">
            {pts.length < (measure === "area" ? 3 : 2) ? (
              <span className="text-muted-foreground">Tap the map to place points{measure === "area" ? " around the shape" : ""}.</span>
            ) : measure === "distance" ? (
              <span className="text-lg font-bold">{fmtFt(lengthFt)}</span>
            ) : (
              <div>
                <span className="text-lg font-bold">{Math.round(areaSqFt).toLocaleString()} sq ft</span>
                <span className="ml-2 text-muted-foreground">{(areaSqFt / 43560).toFixed(3)} ac</span>
                <div className="text-xs text-muted-foreground">Perimeter {fmtFt(lengthFt + closeFt)}</div>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="absolute bottom-6 right-2.5 z-[500] flex flex-col overflow-hidden rounded-full border bg-card shadow-panel">
        {[
          { label: "S Pen Air inspection", icon: <ScanEye className="h-5 w-5" />, active: airInspection, on: () => setAirInspection((value) => !value) },
          { label: "Measure distance or area", icon: <Ruler className="h-5 w-5" />, active: measure !== "off", on: () => { setMeasure(measure === "off" ? "distance" : "off"); setPts([]); } },
          { label: "Zoom to my location", icon: locating ? <Loader2 className="h-5 w-5 animate-spin" /> : <LocateFixed className="h-5 w-5" />, on: () => locate(false) },
          { label: "Zoom to county boundary", icon: <Maximize2 className="h-5 w-5" />, on: () => { const b = countyBounds.current; if (b) mapRef.current?.fitBounds(b, { padding: [24, 24] }); } },
          { label: "Zoom in", icon: <Plus className="h-5 w-5" />, on: () => mapRef.current?.zoomIn(), fine: true },
          { label: "Zoom out", icon: <Minus className="h-5 w-5" />, on: () => mapRef.current?.zoomOut(), fine: true },
        ].map((b) => (
          <Button
            key={b.label}
            type="button"
            aria-label={b.label}
            title={b.label}
            variant="ghost"
            size="icon"
            aria-pressed={b.active}
            onClick={b.on}
            className={`flex h-11 w-11 rounded-none items-center justify-center border-b last:border-0 transition-colors ${b.fine ? "pointer-coarse:hidden" : ""} ${b.active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"}`}
          >
            {b.icon}
          </Button>
        ))}
      </div>
    </div>
  );
}

// Spherical polygon area in square meters.
function polygonAreaM2(pts: [number, number][]) {
  const R = 6378137, rad = Math.PI / 180;
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [la1, lo1] = pts[i]!;
    const [la2, lo2] = pts[(i + 1) % pts.length]!;
    a += (lo2 - lo1) * rad * (2 + Math.sin(la1 * rad) + Math.sin(la2 * rad));
  }
  return Math.abs((a * R * R) / 2);
}

export { featureCenter };
