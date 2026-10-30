import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { Loader2 } from "lucide-react";
import { money, parcelAtPoint, propertyAddress, type ParcelFeature } from "@/lib/parcels";

type Props = { map: Leaflet.Map; L: typeof Leaflet; enabled: boolean };

/** A second, noninteractive map provides real magnification, not a stretched screenshot. */
export function PenInspection({ map, L, enabled }: Props) {
  const lensRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [parcel, setParcel] = useState<ParcelFeature | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const container = lensRef.current;
    if (!container || !enabled) { setVisible(false); return; }
    const lens = L.map(container, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false });
    let tiles: Leaflet.TileLayer | null = null;
    let outline: Leaflet.GeoJSON | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let generation = 0;
    let lastPoint: Leaflet.LatLng | null = null;
    const syncTiles = () => {
      map.eachLayer((layer) => {
        if (!(layer instanceof L.TileLayer)) return;
        // Leaflet has no public getter for the source template.
        const url = (layer as Leaflet.TileLayer & { _url?: string })._url;
        if (!url) return;
        tiles?.remove();
        tiles = L.tileLayer(url, { ...layer.options, attribution: "", maxZoom: 22 }).addTo(lens);
      });
    };
    syncTiles();
    const hide = () => { generation++; clearTimeout(timer); lastPoint = null; setVisible(false); };
    const hover = (event: PointerEvent) => {
      if (event.pointerType !== "pen" || event.buttons !== 0 || (event.target instanceof Element && event.target.closest(".leaflet-control"))) { hide(); return; }
      const point = map.mouseEventToLatLng(event);
      setVisible(true);
      lens.invalidateSize({ animate: false });
      lens.setView(point, Math.min(map.getZoom() + 2, 21), { animate: false });
      // Tiny digitizer jitter should not restart the lookup indefinitely.
      if (lastPoint && map.latLngToContainerPoint(lastPoint).distanceTo(map.latLngToContainerPoint(point)) < 8) return;
      lastPoint = point;
      const request = ++generation;
      clearTimeout(timer);
      setParcel(null); setStatus("loading"); outline?.remove(); outline = null;
      timer = setTimeout(async () => {
        try {
          const found = await parcelAtPoint(point.lat, point.lng);
          if (request !== generation) return;
          setParcel(found); setStatus("ready");
          if (found?.geometry) outline = L.geoJSON(found, { interactive: false, style: { color: "var(--primary)", weight: 3, fillOpacity: 0.15 } }).addTo(lens);
        } catch { if (request === generation) setStatus("error"); }
      }, 300);
    };
    const host = map.getContainer();
    host.addEventListener("pointermove", hover);
    host.addEventListener("pointerleave", hide);
    host.addEventListener("pointerdown", hide);
    host.addEventListener("pointercancel", hide);
    map.on("movestart", hide);
    map.on("baselayerchange", syncTiles);
    return () => {
      hide(); host.removeEventListener("pointermove", hover); host.removeEventListener("pointerleave", hide); host.removeEventListener("pointerdown", hide); host.removeEventListener("pointercancel", hide);
      map.off("movestart", hide); map.off("baselayerchange", syncTiles); lens.remove();
    };
  }, [map, L, enabled]);

  return (
    <section aria-label="S Pen Air inspection" aria-hidden={!visible} className={`pointer-events-none absolute left-3 top-28 z-[650] w-60 max-w-[calc(100%-5rem)] overflow-hidden rounded-md border bg-card shadow-panel ${visible ? "visible" : "invisible"}`}>
      <div className="relative h-40">
        <div ref={lensRef} className="h-full w-full" />
        <span className="pen-inspection-crosshair absolute inset-0" />
        <span className="absolute left-2 top-2 rounded bg-card/90 px-2 py-1 font-mono text-xs">Air inspection · 4×</span>
        <span className="absolute bottom-1 right-2 bg-card/90 px-1 text-[10px] text-muted-foreground">Esri · Surry County GIS</span>
      </div>
      <div className="space-y-1 p-2 text-xs" role="status">
        {status === "loading" ? <span className="flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" /> Checking parcel</span> : status === "error" ? "County GIS unavailable" : parcel ? <>
          <p className="break-all font-mono font-semibold">{parcel.properties.Parcel}</p>
          <p className="break-words">{parcel.properties.Name1 || "Owner unavailable"}</p>
          {propertyAddress(parcel.properties) && <p className="break-words text-muted-foreground">{propertyAddress(parcel.properties)}</p>}
          <p>Building value <span className="font-mono font-semibold">{money(parcel.properties.ParcelBuildingValue)}</span></p>
        </> : "No parcel at this point"}
      </div>
    </section>
  );
}