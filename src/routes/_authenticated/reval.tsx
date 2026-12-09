import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Upload, ArrowUp, Check, ChevronLeft, ChevronRight, Download, FileText, Mic, MicOff, Navigation, Plus, Route as RouteIcon, Trash2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { RecordCardViewer } from "@/components/RecordCardViewer";
import { featureCenter, parcelsByIds, parcelsOnStreet, propertyAddress, type ParcelFeature } from "@/lib/parcels";
import { neighborhoodLabel, parseNeighborhoodCsv } from "@/lib/neighborhood-csv";
import { planConnectedRoute } from "@/lib/reval-roads";
import { enqueue } from "@/lib/offline-queue";
import { fieldHaptic } from "@/lib/haptics";
import { bearingDeg, changedCsv, distanceFt, hasBuilding, loadSweeps, planRoads, saveSweeps, sweepOrder, uniqueSweepParcels, type Sweep, type SweepParcel } from "@/lib/reval";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/reval")({
  head: () => ({
    meta: [
      { title: "Reval sweeps — Surry County Tax Office" },
      { name: "description", content: "Inspect neighborhoods in a driver-side vehicle sweep, review parcels, dictate notes, and export changes." },
      { property: "og:title", content: "Reval sweeps — Surry County Tax Office" },
      { property: "og:description", content: "Inspect neighborhoods in a driver-side vehicle sweep, review parcels, dictate notes, and export changes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RevalPage,
});

function RevalPage() {
  const [uid, setUid] = useState<string | null>(null);
  const [sweeps, setSweeps] = useState<Sweep[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [name, setName] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const id = data.session?.user.id ?? null;
      setUid(id);
      if (id) setSweeps(loadSweeps(id));
    });
  }, []);
  const persist = (next: Sweep[]) => { setSweeps(next); if (uid) saveSweeps(uid, next); };
  const update = (s: Sweep) => persist(sweeps.map((x) => (x.id === s.id ? s : x)));
  const active = sweeps.find((s) => s.id === activeId) ?? null;
  const [hoods, setHoods] = useState<{ neighborhood: string; neighborhoodName: string | null; parcels: number }[]>([]);
  const [hood, setHood] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const loadHoods = async () => {
    const { data, error } = await supabase.rpc("neighborhood_labels");
    if (error) { toast.error("Couldn't load the neighborhood list."); return; }
    setHoods((data ?? []).map((r) => ({ neighborhood: r.neighborhood, neighborhoodName: r.neighborhood_name, parcels: Number(r.parcels) })));
  };
  useEffect(() => { void loadHoods(); }, []);

  const uploadHoods = async (file: File) => {
    try {
      const rows = parseNeighborhoodCsv(await file.text());
      if (!rows.length) throw new Error("No parcel/neighborhood pairs found. Save the file as plain CSV with a Parcel and Neighborhood column.");
      const n = new Set(rows.map((r) => r.neighborhood)).size;
      if (!confirm(`Replace the neighborhood list with ${rows.length} parcels in ${n} neighborhoods?`)) return;
      setBusy("Clearing old list…");
      const del = await supabase.from("neighborhood_parcels").delete().neq("parcel_id", "");
      if (del.error) throw del.error;
      const now = new Date().toISOString();
      for (let i = 0; i < rows.length; i += 1000) {
        setBusy(`Uploading ${Math.min(i + 1000, rows.length)} of ${rows.length}…`);
        const { error } = await supabase.from("neighborhood_parcels").insert(rows.slice(i, i + 1000).map((r) => ({ parcel_id: r.pin, neighborhood: r.neighborhood, neighborhood_name: r.neighborhoodName ?? null, uploaded_at: now })));
        if (error) throw error;
      }
      toast.success(`Uploaded ${rows.length} parcels in ${n} neighborhoods.`);
      await loadHoods();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    } finally { setBusy(null); if (fileRef.current) fileRef.current.value = ""; }
  };

  const startHood = async () => {
    if (!hood) return;
    try {
      setBusy("Loading neighborhood parcels…");
      const pins: string[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("neighborhood_parcels").select("parcel_id").eq("neighborhood", hood).order("parcel_id").range(from, from + 999);
        if (error) throw error;
        pins.push(...(data ?? []).map((r) => r.parcel_id));
        if (!data || data.length < 1000) break;
      }
      setBusy(`Pulling ${pins.length} parcels from the county…`);
      const feats = await parcelsByIds(pins, "*");
      const buildingRecords = feats.filter((f) => hasBuilding(f.properties));
      const parcels = uniqueSweepParcels(buildingRecords.map(toSweepParcel));
      if (!parcels.length) throw new Error("No parcels with building value were found in this neighborhood.");
      const roads = planRoads(parcels);
      setBusy("Connecting neighborhood roads…");
      let route: Awaited<ReturnType<typeof planConnectedRoute>> | undefined;
      try { route = await planConnectedRoute(parcels); } catch (e) { toast.warning(e instanceof Error ? e.message : "Route planning unavailable; road order kept."); }
      const label = neighborhoodLabel(hood, hoods.find((h) => h.neighborhood === hood)?.neighborhoodName);
      const s: Sweep = { id: crypto.randomUUID(), name: label, township: null, roads, parcels, created: new Date().toISOString(), ...route };
      persist([s, ...sweeps]); setActiveId(s.id);
      toast.success(`${label}: ${parcels.length} properties${route ? ", connected route ready" : ""}. ${feats.length - buildingRecords.length} without building value omitted.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load that neighborhood.");
    } finally { setBusy(null); }
  };

  return (
    <div className="flex h-dvh flex-col bg-background">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto p-3 sm:p-6">
        {active ? (
          <SweepView sweep={active} onChange={update} onBack={() => setActiveId(null)} />
        ) : (
          <div className="space-y-4">
            <div>
              <h1 className="font-display text-2xl font-extrabold">Reval sweeps</h1>
            </div>
            <div className="space-y-2 rounded-lg border bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold">Start from a neighborhood</div>
                <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && uploadHoods(e.target.files[0])} />
                <Button size="sm" variant="outline" disabled={!!busy} onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> Upload neighborhoods</Button>
              </div>
              {hoods.length ? (
                <div className="flex gap-2">
                  <select value={hood} onChange={(e) => setHood(e.target.value)} aria-label="Neighborhood" className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm">
                    <option value="">Choose a neighborhood…</option>
                    {hoods.map((h) => <option key={h.neighborhood} value={h.neighborhood}>{neighborhoodLabel(h.neighborhood, h.neighborhoodName)} · {h.parcels} parcels</option>)}
                  </select>
                  <Button disabled={!hood || !!busy} onClick={() => void startHood()}>Start sweep</Button>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Upload a CSV with a Parcel column and a Neighborhood column to pick neighborhoods here.</p>
              )}
              {busy && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> {busy}</p>}
            </div>
            <p className="text-xs text-muted-foreground">Or build one by hand from its roads:</p>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim()) return;
                const s: Sweep = { id: crypto.randomUUID(), name: name.trim(), township: null, roads: [], parcels: [], created: new Date().toISOString() };
                persist([s, ...sweeps]); setName(""); setActiveId(s.id);
              }}
            >
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Neighborhood name or code, e.g. 0412" />
              <Button type="submit"><Plus className="h-4 w-4" /> New</Button>
            </form>
            <ul className="space-y-2">
              {sweeps.map((s) => {
                const inc = s.parcels.filter((p) => p.included);
                const done = inc.filter((p) => p.status !== "pending").length;
                const changed = inc.filter((p) => p.status === "changed").length;
                return (
                  <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg border bg-card p-3">
                    <button className="min-w-0 flex-1 text-left" onClick={() => setActiveId(s.id)}>
                      <div className="font-semibold">{s.name}</div>
                      <div className="text-xs text-muted-foreground">{s.roads.length} roads · {done}/{inc.length} reviewed · {changed} changed</div>
                    </button>
                    <Button variant="ghost" size="icon" aria-label="Delete sweep" onClick={() => confirm(`Delete "${s.name}"?`) && persist(sweeps.filter((x) => x.id !== s.id))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </li>
                );
              })}
              {!sweeps.length && <li className="text-sm text-muted-foreground">No sweeps yet.</li>}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
}

function toSweepParcel(f: ParcelFeature): SweepParcel {
  const pr = f.properties, c = featureCenter(f);
  const street = [pr.StreetDirection, pr.StreetName, pr.StreetType].filter(Boolean).join(" ").toUpperCase() || "NO ROAD LISTED";
  return {
    pin: pr.Parcel, house: pr.HouseNumber ?? null, street, address: propertyAddress(pr), owner: pr.Name1 ?? null,
    lat: c ? c[0] : null, lng: c ? c[1] : null, included: true, status: "pending", note: "", reviewedAt: null,
  };
}

function useGps() {
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  useEffect(() => {
    if (!navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition((p) => {
      setPos({ lat: p.coords.latitude, lng: p.coords.longitude });
      if (p.coords.heading != null && !Number.isNaN(p.coords.heading) && (p.coords.speed ?? 0) > 1) setHeading(p.coords.heading);
    }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
    const onOrient = (e: DeviceOrientationEvent) => {
      const w = (e as unknown as { webkitCompassHeading?: number }).webkitCompassHeading;
      if (w != null) setHeading(w);
      else if (e.absolute && e.alpha != null) setHeading((360 - e.alpha) % 360);
    };
    window.addEventListener("deviceorientationabsolute", onOrient as EventListener);
    return () => { navigator.geolocation.clearWatch(id); window.removeEventListener("deviceorientationabsolute", onOrient as EventListener); };
  }, []);
  return { pos, heading };
}

function SweepView({ sweep, onChange, onBack }: { sweep: Sweep; onChange: (s: Sweep) => void; onBack: () => void }) {
  const [mode, setMode] = useState<"setup" | "walk">(sweep.parcels.length ? "walk" : "setup");
  const [road, setRoad] = useState("");
  const [loading, setLoading] = useState(false);
  const order = useMemo(() => sweepOrder(sweep.parcels, sweep.roads, sweep.routePins), [sweep]);
  const firstPending = order.findIndex((p) => p.status === "pending");
  const [idx, setIdx] = useState(Math.max(0, firstPending));
  const cur = order[Math.min(idx, order.length - 1)];
  const next = order.slice(idx + 1).find((p) => p.status === "pending") ?? order[idx + 1];
  const { pos, heading } = useGps();

  const patch = (pin: string, ch: Partial<SweepParcel>) =>
    onChange({ ...sweep, ...(ch.included !== undefined ? { routePins: undefined, routePath: undefined, routeMiles: undefined, routeMode: undefined, routeUncertainPins: undefined, routeInferredPins: undefined } : {}), parcels: sweep.parcels.map((p) => (p.pin === pin ? { ...p, ...ch } : p)) });

  const planRoute = async () => {
    setLoading(true);
    try {
      const route = await planConnectedRoute(sweep.parcels, pos);
      onChange({ ...sweep, ...route }); setIdx(0);
      toast.success(`Driver-side sweep planned: ${route.routeMiles.toFixed(1)} miles.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't connect these roads."); }
    finally { setLoading(false); }
  };

  const addRoad = async () => {
    if (!road.trim()) return;
    setLoading(true);
    try {
      const feats = await parcelsOnStreet(road);
      const known = new Set(sweep.parcels.map((p) => p.pin));
      const added = uniqueSweepParcels(feats.filter((f) => hasBuilding(f.properties) && !known.has(f.properties.Parcel)).map(toSweepParcel));
      if (!added.length) { toast.error(feats.length ? "Those parcels are already in this sweep." : "No parcels found on that road."); return; }
      const roads = [...sweep.roads, ...new Set(added.map((p) => p.street))].filter((r, i, a) => a.indexOf(r) === i);
      onChange({ ...sweep, roads, parcels: [...sweep.parcels, ...added], routePins: undefined, routePath: undefined, routeMiles: undefined, routeMode: undefined, routeUncertainPins: undefined, routeInferredPins: undefined });
      toast.success(`Added ${added.length} parcels. Uncheck any outside the neighborhood.`);
      setRoad("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't reach the county.");
    } finally { setLoading(false); }
  };

  const exportChanged = () => {
    const csv = changedCsv(sweep);
    if (csv.split("\n").length < 2) { toast.info("No changed parcels to export yet."); return; }
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = `reval-${sweep.name.replace(/\W+/g, "_")}-changed.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const inc = sweep.parcels.filter((p) => p.included);
  const done = inc.filter((p) => p.status !== "pending").length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}><ChevronLeft className="h-4 w-4" /> Sweeps</Button>
        <h1 className="font-display text-xl font-extrabold">{sweep.name}</h1>
        <Badge variant="secondary">{done}/{inc.length}</Badge>
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant={mode === "setup" ? "default" : "outline"} onClick={() => setMode("setup")}>Roads</Button>
          <Button size="sm" variant={mode === "walk" ? "default" : "outline"} onClick={() => setMode("walk")} disabled={!inc.length}>Inspect</Button>
          <Button size="sm" variant="outline" onClick={exportChanged}><Download className="h-4 w-4" /> Export changed</Button>
        </div>
      </div>

      {sweep.routePins && <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><RouteIcon className="h-4 w-4" /> {sweep.routeMode === "driver-side" ? "Driver-side sweep" : "Previous walking route — replan in Roads"} · {sweep.routeMiles?.toFixed(1)} mi <span>· Verify legal turns and turnarounds. Not turn-by-turn navigation.</span></div>}
      {!!sweep.routeUncertainPins?.length && <p className="text-xs text-destructive">Road side uncertain for {sweep.routeUncertainPins.length} properties; verify their position before inspection.</p>}
      {!!sweep.routeInferredPins?.length && <p className="text-xs text-destructive">County road match inferred for {sweep.routeInferredPins.length} properties; verify their route before driving.</p>}
      {mode === "setup" ? (
        <div className="space-y-3">
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void addRoad(); }}>
            <Input value={road} onChange={(e) => setRoad(e.target.value)} placeholder="Road name, e.g. Oak Ridge Rd" />
            <Button type="submit" disabled={loading}><Plus className="h-4 w-4" /> {loading ? "Loading…" : "Add road"}</Button>
          </form>
          {inc.length > 0 && (
            <Button variant="outline" size="sm" disabled={loading} onClick={() => void planRoute()}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RouteIcon className="h-4 w-4" />} Plan driver-side sweep{pos ? " from my location" : ""}
            </Button>
          )}
          {sweep.roads.map((r, ri) => {
            const list = sweep.parcels.filter((p) => p.street === r).sort((a, b) => (a.house ?? 0) - (b.house ?? 0));
            return (
              <section key={r} className="rounded-lg border bg-card">
                <header className="flex items-center justify-between border-b px-3 py-2">
                  <div className="font-semibold"><span className="mr-2 font-mono text-xs text-muted-foreground">{ri + 1}.</span>{r}</div>
                  <Button variant="ghost" size="sm" onClick={() => onChange({ ...sweep, roads: sweep.roads.filter((x) => x !== r), parcels: sweep.parcels.filter((p) => p.street !== r), routePins: undefined, routePath: undefined, routeMiles: undefined, routeMode: undefined, routeUncertainPins: undefined, routeInferredPins: undefined })}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </header>
                <ul className="divide-y">
                  {list.map((p) => (
                    <li key={p.pin} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                      <input type="checkbox" className="h-4 w-4 accent-primary" checked={p.included} onChange={(e) => patch(p.pin, { included: e.target.checked })} aria-label={`Include ${p.address ?? p.pin}`} />
                      <span className={cn("min-w-0 flex-1 truncate", !p.included && "text-muted-foreground line-through")}>{p.address ?? "No address"} <span className="text-xs text-muted-foreground">· {p.owner}</span></span>
                      <span className="font-mono text-xs text-muted-foreground">{p.pin}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : cur ? (
        <WalkCard
          key={cur.pin}
          parcel={cur}
          position={`${order.indexOf(cur) + 1} of ${order.length}`}
          next={next && next.pin !== cur.pin ? next : null}
          sideUncertain={sweep.routeUncertainPins?.includes(cur.pin) ?? false}
          roadInferred={sweep.routeInferredPins?.includes(cur.pin) ?? false}
          pos={pos}
          heading={heading}
          onPrev={() => setIdx((i) => Math.max(0, i - 1))}
          onNext={() => setIdx((i) => Math.min(order.length - 1, i + 1))}
          onSave={async (status, note) => {
            patch(cur.pin, { status, note, reviewedAt: new Date().toISOString() });
            if (note.trim()) {
              try {
                await enqueue({ kind: "note", payload: { parcel_id: cur.pin, parcel_owner: cur.owner, parcel_address: cur.address, lat: cur.lat, lng: cur.lng, body: note.trim(), tags: ["Reval", status === "changed" ? "Changed" : "No change"] } });
              } catch (e) { toast.error(e instanceof Error ? e.message : "Note not saved"); }
            } else fieldHaptic("save");
            const ni = order.findIndex((p, i) => i > idx && p.status === "pending");
            setIdx(ni >= 0 ? ni : Math.min(order.length - 1, idx + 1));
          }}
        />
      ) : null}
    </div>
  );
}

function WalkCard({ parcel, position, next, sideUncertain, roadInferred, pos, heading, onPrev, onNext, onSave }: {
  sideUncertain: boolean; roadInferred: boolean; parcel: SweepParcel; position: string; next: SweepParcel | null; pos: { lat: number; lng: number } | null; heading: number | null;
  onPrev: () => void; onNext: () => void; onSave: (s: "nochange" | "changed", note: string) => void;
}) {
  const [note, setNote] = useState(parcel.note);
  const [card, setCard] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<any>(null);
  useEffect(() => () => recRef.current?.stop(), []);
  const toggleMic = () => {
    if (listening) { recRef.current?.stop(); recRef.current = null; setListening(false); return; }
    const w = window as unknown as Record<string, new () => any>;
    const SR = w["SpeechRecognition"] || w["webkitSpeechRecognition"];
    if (!SR) { toast.error("Voice dictation isn't supported in this browser."); return; }
    const rec = new SR();
    rec.lang = "en-US"; rec.continuous = true; rec.interimResults = false;
    rec.onresult = (e: any) => {
      const r = e.results[e.results.length - 1];
      if (r?.isFinal) setNote((n) => (n ? `${n.trimEnd()} ` : "") + String(r[0].transcript).trim());
    };
    rec.onend = () => { if (recRef.current === rec) { recRef.current = null; setListening(false); } };
    recRef.current = rec; rec.start(); setListening(true);
  };

  const target = parcel.status === "pending" ? parcel : next;
  const tgt = target?.lat != null && target.lng != null ? { lat: target.lat, lng: target.lng } : null;
  const dist = pos && tgt ? distanceFt(pos, tgt) : null;
  const brg = pos && tgt ? bearingDeg(pos, tgt) : null;
  const arrow = brg == null ? null : heading == null ? brg : (brg - heading + 360) % 360;
  const fmt = (ft: number) => (ft > 1500 ? `${(ft / 5280).toFixed(2)} mi` : `${Math.round(ft)} ft`);

  return (
    <div className="space-y-3">
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase text-muted-foreground">Stop {position} · {parcel.street}</div>
            <div className="flex flex-wrap gap-1">
              {sideUncertain && <Badge variant="destructive">Verify road side</Badge>}
              {roadInferred && <Badge variant="outline">Verify road match</Badge>}
            </div>
            <div className="font-display text-2xl font-extrabold">{parcel.address ?? "No address"}</div>
            <div className="text-sm">{parcel.owner}</div>
            <div className="font-mono text-xs text-muted-foreground">PIN {parcel.pin}</div>
          </div>
          {parcel.status !== "pending" && <Badge variant={parcel.status === "changed" ? "default" : "secondary"}>{parcel.status === "changed" ? "Changed" : "No change"}</Badge>}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setCard(true)}><FileText className="h-4 w-4" /> Record card</Button>
          <Button size="sm" variant="outline" asChild><Link to="/map" search={{ parcel: parcel.pin }}><MapPin className="h-4 w-4" /> Map</Link></Button>
          {tgt && <Button size="sm" variant="outline" asChild><a href={`https://www.google.com/maps/dir/?api=1&destination=${tgt.lat},${tgt.lng}`} target="_blank" rel="noreferrer"><Navigation className="h-4 w-4" /> Directions</a></Button>}
        </div>
      </div>

      {target && (
        <div className="flex items-center gap-3 rounded-lg border bg-secondary/40 p-3">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            {arrow == null ? <Navigation className="h-5 w-5" /> : <ArrowUp className="h-6 w-6 transition-transform" style={{ transform: `rotate(${arrow}deg)` }} />}
          </div>
          <div className="min-w-0 text-sm">
            <div className="text-xs font-semibold uppercase text-muted-foreground">{target.pin === parcel.pin ? "This property" : "Next property"}</div>
            <div className="truncate font-semibold">{target.address ?? target.pin}</div>
            <div className="text-xs text-muted-foreground">{dist == null ? "Waiting for GPS…" : `${fmt(dist)} away${heading == null ? " · arrow points north-up" : ""}`}</div>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <div className="relative">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} placeholder="Field note — tap the mic and speak" className="pr-12" />
          <Button type="button" size="icon" variant={listening ? "destructive" : "secondary"} className="absolute right-2 top-2" onClick={toggleMic} aria-label={listening ? "Stop dictation" : "Dictate note"}>
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => onSave("nochange", note)}><Check className="h-4 w-4" /> No change</Button>
          <Button onClick={() => { if (!note.trim()) { toast.error("Add a note describing the change."); return; } onSave("changed", note); }}>Save as changed</Button>
        </div>
        <div className="flex justify-between">
          <Button variant="ghost" size="sm" onClick={onPrev}><ChevronLeft className="h-4 w-4" /> Previous</Button>
          <Button variant="ghost" size="sm" onClick={onNext}>Skip <ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>
      {card && <RecordCardViewer pin={parcel.pin} open={card} onOpenChange={setCard} />}
    </div>
  );
}
