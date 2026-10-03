import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MapPin, MousePointerClick, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { historyQuery, type HistoryEntry, type HistoryKind } from "@/lib/history";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/history")({
  head: () => ({
    meta: [
      { title: "History — Surry County Tax Office" },
      { name: "description", content: "Parcels you recently searched for or selected on the map." },
      { property: "og:title", content: "History — Surry County Tax Office" },
      { property: "og:description", content: "Parcels you recently searched for or selected on the map." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HistoryPage,
});

function HistoryPage() {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery(historyQuery);
  const [tab, setTab] = useState<HistoryKind>("search");

  const del = useMutation({
    mutationFn: async (target: { id?: string; kind?: HistoryKind }) => {
      let q = supabase.from("parcel_history" as never).delete();
      if (target.id) q = q.eq("id", target.id);
      else if (target.kind) q = q.eq("kind", target.kind);
      else q = q.not("id", "is", null);
      const { error } = await q;
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["history"] }),
    onError: () => toast.error("Couldn't delete history."),
  });

  const rows = data.filter((r) => r.kind === tab);

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-extrabold">History</h1>
            <p className="text-sm text-muted-foreground">Private to you. Entries are deleted automatically after 72 hours.</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={!data.length || del.isPending}
            onClick={() => confirm("Delete all history?") && del.mutate({})}
          >
            <Trash2 className="h-4 w-4" /> Clear all
          </Button>
        </div>

        <div className="mb-3 flex gap-1 rounded-lg bg-muted p-1">
          {([
            ["search", "Searched", Search],
            ["select", "Selected", MousePointerClick],
          ] as const).map(([k, label, Icon]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold",
                tab === k ? "bg-card shadow-sm" : "text-muted-foreground",
              )}
            >
              <Icon className="h-4 w-4" /> {label} ({data.filter((r) => r.kind === k).length})
            </button>
          ))}
        </div>

        {rows.length > 0 && (
          <div className="mb-2 flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => del.mutate({ kind: tab })} disabled={del.isPending}>
              Clear {tab === "search" ? "searched" : "selected"}
            </Button>
          </div>
        )}

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No {tab === "search" ? "searched" : "selected"} parcels yet.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border bg-card">
            {rows.map((r) => (
              <Row key={r.id} r={r} onDelete={() => del.mutate({ id: r.id })} />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

function Row({ r, onDelete }: { r: HistoryEntry; onDelete: () => void }) {
  return (
    <li className="flex items-center gap-2 p-3">
      <Link to="/map" search={{ parcel: r.parcel_id }} className="group flex min-w-0 flex-1 items-start gap-2">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div className="min-w-0">
          <div className="truncate font-semibold group-hover:underline">{r.parcel_owner || "Unknown owner"}</div>
          <div className="truncate text-sm text-muted-foreground">{r.parcel_address || "No address"}</div>
          <div className="font-mono text-xs text-muted-foreground">
            PIN {r.parcel_id} · {new Date(r.created_at).toLocaleString()}
          </div>
        </div>
      </Link>
      <Button variant="ghost" size="icon" aria-label="Delete entry" onClick={onDelete}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </li>
  );
}
