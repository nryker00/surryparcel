import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { historyQuery } from "@/lib/history";
import { Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { parcelById, propertyAddress, searchParcels, type ParcelFeature } from "@/lib/parcels";

export function ParcelSearch({ onPick, focusOnLaunch = false }: { onPick: (f: ParcelFeature) => void; focusOnLaunch?: boolean }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ParcelFeature[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focusOnLaunch) inputRef.current?.focus(); }, [focusOnLaunch]);
  const { data: history = [] } = useQuery(historyQuery);
  const recent = history.filter((h, i, a) => a.findIndex((x) => x.parcel_id === h.parcel_id) === i).slice(0, 3);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  useEffect(() => {
    if (q.trim().length < 3) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        setResults(await searchParcels(q));
        setOpen(true);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="relative w-full">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        ref={inputRef}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { if (e.key === "Escape") { setOpen(false); e.currentTarget.blur(); } }}
        placeholder="Owner, address, or parcel #"
        className="h-11 bg-card pl-9 shadow-panel"
      />
      {loading && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
      {open && q.trim().length < 3 && recent.length > 0 && (
        <div className="absolute inset-x-0 top-12 rounded-lg border bg-popover shadow-panel">
          <p className="px-3 pt-2 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Recent</p>
          {recent.map((h) => (
            <button
              key={h.id}
              className="block w-full border-b px-3 py-2 text-left last:border-0 hover:bg-muted"
              onMouseDown={(e) => e.preventDefault()}
              onClick={async () => {
                setOpen(false);
                const f = await parcelById(h.parcel_id).catch(() => null);
                if (f) onPick(f);
              }}
            >
              <div className="truncate text-sm font-semibold">{h.parcel_owner || "Unknown owner"}</div>
              <div className="flex justify-between gap-2 text-xs text-muted-foreground">
                <span className="truncate">{h.parcel_address || "—"}</span>
                <span className="font-mono">{h.parcel_id}</span>
              </div>
            </button>
          ))}
        </div>
      )}
      {open && q.trim().length >= 3 && !loading && (
        <div className="absolute inset-x-0 top-12 max-h-80 overflow-y-auto rounded-lg border bg-popover shadow-panel">
          {results.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">No matches.</p>
          ) : (
            results.map((r) => (
              <button
                key={r.properties.OBJECTID}
                className="block w-full border-b px-3 py-2 text-left last:border-0 hover:bg-muted"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(r);
                  setOpen(false);
                }}
              >
                <div className="truncate text-sm font-semibold">{r.properties.Name1}</div>
                <div className="flex justify-between gap-2 text-xs text-muted-foreground">
                  <span className="truncate">{propertyAddress(r.properties) || "—"}</span>
                  <span className="font-mono">{r.properties.Parcel}</span>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
