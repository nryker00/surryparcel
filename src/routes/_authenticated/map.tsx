import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { logHistory, type HistoryKind } from "@/lib/history";
import { useEffect, useRef, useState } from "react";
import { mapSearchSchema } from "@/lib/map-search";
import { toast } from "sonner";
import { AppHeader } from "@/components/AppHeader";
import { ParcelMap } from "@/components/ParcelMap";
import { ParcelPanel } from "@/components/ParcelPanel";
import { ParcelSearch } from "@/components/ParcelSearch";
import { UcUpload } from "@/components/UcUpload";
import { notesQuery } from "@/lib/notes";
import { parcelById, type ParcelFeature } from "@/lib/parcels";
import { fieldHaptic } from "@/lib/haptics";

export const Route = createFileRoute("/_authenticated/map")({
  validateSearch: mapSearchSchema,
  head: () => ({
    meta: [
      { title: "Map — Surry County Tax Office" },
      { name: "description", content: "Interactive Surry County parcel map with tax data, notes and photos." },
      { property: "og:title", content: "Map — Surry County Tax Office" },
      { property: "og:description", content: "Interactive Surry County parcel map with tax data, notes and photos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MapPage,
});

function MapPage() {
  const { parcel: pin, action } = Route.useSearch();
  const navigate = useNavigate({ from: "/map" });
  const qc = useQueryClient();
  const { data: notes = [] } = useQuery(notesQuery);
  const [selected, setSelected] = useState<ParcelFeature | null>(null);
  const [launch, setLaunch] = useState<"locate" | "search" | undefined>();
  useEffect(() => {
    const pending = sessionStorage.getItem("field-launch");
    sessionStorage.removeItem("field-launch");
    if (!action && pending === "notes") { void navigate({ to: "/notes", replace: true }); return; }
    const next = action ?? pending;
    if (next === "locate" || next === "search") setLaunch(next);
    if (action) void navigate({ search: pin ? { parcel: pin } : {}, replace: true });
  }, [action, pin, navigate]);

  useEffect(() => {
    if (!pin || selected?.properties.Parcel === pin) return;
    parcelById(pin)
      .then((f) => (f ? setSelected(f) : toast.error("Parcel not found")))
      .catch(() => toast.error("Couldn't reach county GIS."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin]);

  const select = (f: ParcelFeature | null, kind: HistoryKind = "select") => {
    if (f && f.properties.Parcel !== selected?.properties.Parcel) fieldHaptic("select");
    setSelected(f);
    navigate({ search: f ? { parcel: f.properties.Parcel } : {}, replace: true });
    if (f && f.properties.Parcel !== selected?.properties.Parcel) {
      logHistory(f, kind)
        .then(() => qc.invalidateQueries({ queryKey: ["history"] }))
        .catch(() => {});
    }
  };

  // Android back gesture: close an open popup first, then the parcel card, before leaving the map.
  const selectedPin = selected?.properties.Parcel;
  useEffect(() => {
    if (!selectedPin) return;
    const guard = () => window.history.pushState({ ...window.history.state, fieldBack: true }, "", window.location.href);
    guard();
    const onPop = () => {
      if (document.querySelector("[role=dialog]")) {
        (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        guard();
      } else {
        select(null);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPin]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "Escape" && selected && !/INPUT|TEXTAREA/.test(t.tagName) && !document.querySelector("[role=dialog]")) select(null);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  // Phone drawer: swipe the handle up for full screen, down to shrink or close.
  const [sheetFull, setSheetFull] = useState(false);
  const [dragY, setDragY] = useState(0);
  const dragStart = useRef<number | null>(null);
  useEffect(() => { setSheetFull(false); }, [selectedPin]);
  const endDrag = () => {
    if (dragStart.current == null) return;
    dragStart.current = null;
    const d = dragY;
    setDragY(0);
    if (d < -60) setSheetFull(true);
    else if (d > 60) { if (sheetFull) setSheetFull(false); else select(null); }
  };

  return (
    <div className="flex h-[100dvh] flex-col">
      <AppHeader />
      <div className="relative flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <ParcelMap notes={notes} selected={selected} onSelect={select} launchLocate={launch === "locate"} />
          <div className="absolute left-3 right-14 top-3 z-[600] sm:right-auto sm:w-96">
            <ParcelSearch onPick={(f) => select(f, "search")} focusOnLaunch={launch === "search"} />
          </div>
          <div className="absolute bottom-8 left-3 z-[600] hidden md:block">
            <UcUpload />
          </div>
        </div>
        {selected && (
          <aside
            style={{ transform: dragY ? `translateY(${dragY}px)` : undefined }}
            className={`absolute inset-x-0 bottom-0 z-[700] flex flex-col overscroll-contain rounded-t-2xl border-t bg-card shadow-panel md:static md:h-auto md:w-[400px] md:rounded-none md:border-l md:border-t-0 md:!transform-none ${sheetFull ? "h-full rounded-none" : "h-[55dvh]"} ${dragY ? "" : "transition-[height,transform] duration-200"}`}
          >
            <div
              className="flex shrink-0 cursor-grab touch-none justify-center py-2 md:hidden"
              aria-label="Drag to expand or close"
              onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); dragStart.current = e.clientY; }}
              onPointerMove={(e) => { if (dragStart.current != null) setDragY(e.clientY - dragStart.current); }}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <span className="h-1.5 w-12 rounded-full bg-muted-foreground/40" />
            </div>
            <div className="min-h-0 flex-1">
              <ParcelPanel key={selected.properties.Parcel} parcel={selected} notes={notes} onClose={() => select(null)} />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
