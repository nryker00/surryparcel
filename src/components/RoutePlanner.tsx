import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Loader2, Navigation, Route as RouteIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { featureCenter, parcelById } from "@/lib/parcels";
import type { ParcelReview } from "@/lib/notes";

type Stop = ParcelReview & { ll: [number, number] };
const MAX_STOPS = 25;
const LEG = 9; // Google Maps URL allows ~9 waypoints + destination per link

const dist = (a: [number, number], b: [number, number]) => {
  const r = Math.PI / 180;
  const x = (b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r);
  const y = (b[0] - a[0]) * r;
  return Math.sqrt(x * x + y * y) * 3958.8; // miles, straight-line
};

// Nearest-neighbor tour from start, then 2-opt improvement.
function optimize(start: [number, number] | null, stops: Stop[]) {
  const rest = [...stops];
  const out: Stop[] = [];
  let cur = start ?? rest[0]!.ll;
  while (rest.length) {
    let bi = 0;
    rest.forEach((s, i) => { if (dist(cur, s.ll) < dist(cur, rest[bi]!.ll)) bi = i; });
    const [s] = rest.splice(bi, 1);
    out.push(s!);
    cur = s!.ll;
  }
  const pt = (i: number) => (i < 0 ? start ?? out[0]!.ll : out[i]!.ll);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < out.length - 1; i++)
      for (let k = i + 1; k < out.length; k++) {
        const before = dist(pt(i - 1), pt(i)) + (k + 1 < out.length ? dist(pt(k), pt(k + 1)) : 0);
        const after = dist(pt(i - 1), pt(k)) + (k + 1 < out.length ? dist(pt(i), pt(k + 1)) : 0);
        if (after < before - 1e-9) {
          out.splice(i, k - i + 1, ...out.slice(i, k + 1).reverse());
          improved = true;
        }
      }
  }
  return out;
}

const getPosition = () =>
  new Promise<[number, number] | null>((res) => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(
      (p) => res([p.coords.latitude, p.coords.longitude]),
      () => res(null),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  });

export function RoutePlanner({ reviews }: { reviews: ParcelReview[] }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [route, setRoute] = useState<Stop[]>([]);
  const [start, setStart] = useState<[number, number] | null>(null);

  const plan = async () => {
    setBusy(true);
    try {
      const list = reviews.slice(0, MAX_STOPS);
      if (reviews.length > MAX_STOPS) toast(`Planning the first ${MAX_STOPS} parcels`);
      const [pos, feats] = await Promise.all([getPosition(), Promise.all(list.map((r) => parcelById(r.parcel_id).catch(() => null)))]);
      const stops: Stop[] = [];
      list.forEach((r, i) => {
        const c = feats[i] ? featureCenter(feats[i]!) : null;
        if (c) stops.push({ ...r, ll: c });
      });
      if (!stops.length) throw new Error("Couldn't locate those parcels");
      setStart(pos);
      setRoute(optimize(pos, stops));
      setOpen(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't plan route");
    } finally {
      setBusy(false);
    }
  };

  const legs: Stop[][] = [];
  for (let i = 0; i < route.length; i += LEG + 1) legs.push(route.slice(i, i + LEG + 1));
  const legUrl = (leg: Stop[], idx: number) => {
    const fmt = (ll: [number, number]) => `${ll[0].toFixed(6)},${ll[1].toFixed(6)}`;
    const origin = idx === 0 ? (start ? fmt(start) : "") : fmt(legs[idx - 1]!.at(-1)!.ll);
    const p = new URLSearchParams({ api: "1", travelmode: "driving", destination: fmt(leg.at(-1)!.ll) });
    if (origin) p.set("origin", origin);
    const wp = leg.slice(0, -1).map((s) => fmt(s.ll));
    if (wp.length) p.set("waypoints", wp.join("|"));
    return `https://www.google.com/maps/dir/?${p}`;
  };
  let total = 0;
  route.forEach((s, i) => { const prev = i === 0 ? start : route[i - 1]!.ll; if (prev) total += dist(prev, s.ll); });

  return (
    <>
      <Button size="sm" variant="outline" onClick={plan} disabled={busy || !reviews.length}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RouteIcon className="h-4 w-4" />} Plan inspection route
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Inspection route</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {route.length} stops · about {total.toFixed(1)} mi straight-line
            {start ? " starting from your location" : " (location unavailable — starts at first stop)"}
          </p>
          <ol className="space-y-1.5">
            {route.map((s, i) => (
              <li key={s.id} className="flex items-start gap-2 rounded-md border bg-card p-2 text-sm">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary font-mono text-xs text-primary-foreground">{i + 1}</span>
                <Link to="/map" search={{ parcel: s.parcel_id }} className="min-w-0 hover:text-primary">
                  <div className="truncate font-semibold">{s.parcel_owner || "Unknown owner"}</div>
                  <div className="truncate text-xs text-muted-foreground">{s.parcel_address || "No address"} · <span className="font-mono">PIN {s.parcel_id}</span></div>
                </Link>
              </li>
            ))}
          </ol>
          <div className="space-y-2">
            {legs.map((leg, i) => (
              <Button key={i} className="w-full" onClick={() => window.open(legUrl(leg, i), "_blank", "noopener")}>
                <Navigation className="h-4 w-4" /> Open in Google Maps{legs.length > 1 ? ` — part ${i + 1} (stops ${i * (LEG + 1) + 1}–${i * (LEG + 1) + leg.length})` : ""}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
