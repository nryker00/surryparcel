import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download, Flag, MapPin, Search, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { NOTE_TAGS, notesQuery, notesToCsv, recentPhotosQuery, reviewsQuery } from "@/lib/notes";
import { cn } from "@/lib/utils";
import { RoutePlanner } from "@/components/RoutePlanner";
import { EditNote } from "@/components/EditNote";
import { NotificationEmail } from "@/components/NotificationEmail";

export const Route = createFileRoute("/_authenticated/notes")({
  head: () => ({
    meta: [
      { title: "My notes — Surry County Tax Office" },
      { name: "description", content: "All of your parcel notes in one list, with the parcel each is attached to." },
      { property: "og:title", content: "My notes — Surry County Tax Office" },
      { property: "og:description", content: "All of your parcel notes in one list, with the parcel each is attached to." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: NotesPage,
});

function NotesPage() {
  const qc = useQueryClient();
  const { data: notes = [], isLoading } = useQuery(notesQuery);
  const { data: photos = [] } = useQuery(recentPhotosQuery);
  const { data: reviews = [] } = useQuery(reviewsQuery);
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const s = q.toLowerCase();
    return notes.filter(
      (n) =>
        (!tag || n.tags.includes(tag)) &&
        (!s || [n.body, n.parcel_id, n.parcel_owner, n.parcel_address].some((x) => x?.toLowerCase().includes(s))),
    );
  }, [notes, q, tag]);

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("parcel_notes").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notes"] }),
  });

  const unreview = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("parcel_reviews").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reviews"] }),
  });

  const exportCsv = () => {
    const blob = new Blob([notesToCsv(filtered)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `surry-parcel-notes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">Field log</p>
            <h1 className="font-display text-3xl font-extrabold">My notes</h1>
            <p className="text-sm text-muted-foreground">
              {notes.length} note{notes.length === 1 ? "" : "s"} across {new Set(notes.map((n) => n.parcel_id)).size} parcels
            </p>
          </div>
          <Button variant="outline" onClick={exportCsv} disabled={!filtered.length}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>

        <NotificationEmail />

        <div className="relative mt-6">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes, owners, addresses, parcel #" className="pl-9" />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {[null, ...NOTE_TAGS].map((t) => (
            <button
              key={t ?? "all"}
              onClick={() => setTag(t)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium",
                tag === t ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {t ?? "All"}
            </button>
          ))}
        </div>

        {reviews.length > 0 && (
          <section className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Tagged for review ({reviews.length})</h2>
              <RoutePlanner reviews={reviews} />
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {reviews.map((r) => (
                <div key={r.id} className="flex items-start justify-between gap-2 rounded-lg border border-accent bg-card p-3">
                  <Link to="/map" search={{ parcel: r.parcel_id }} className="group flex min-w-0 items-start gap-2">
                    <Flag className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                    <div className="min-w-0">
                      <div className="truncate font-semibold group-hover:text-primary">{r.parcel_owner || "Unknown owner"}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {r.parcel_address || "No address"} · <span className="font-mono">PIN {r.parcel_id}</span>
                      </div>
                    </div>
                  </Link>
                  <button onClick={() => unreview.mutate(r.id)} aria-label="Remove from review" className="text-muted-foreground hover:text-destructive">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {photos.length > 0 && (
          <section className="mt-6">
            <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Recent photos</h2>
            <div className="mt-2 flex gap-2 overflow-x-auto pb-2">
              {photos.map((p) => (
                <Link key={p.id} to="/map" search={{ parcel: p.parcel_id }} className="group w-28 shrink-0">
                  <div className="aspect-square overflow-hidden rounded-md border bg-muted">
                    {p.url && <img src={p.url} alt={p.caption ?? `Photo of parcel ${p.parcel_id}`} loading="lazy" className="h-full w-full object-cover" />}
                  </div>
                  <div className="mt-1 truncate font-mono text-[10px] text-muted-foreground group-hover:text-primary">PIN {p.parcel_id}</div>
                  <div className="font-mono text-[10px] text-muted-foreground">{new Date(p.created_at).toLocaleDateString()}</div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <div className="mt-6 space-y-3">
          {isLoading && <p className="text-muted-foreground">Loading…</p>}
          {!isLoading && filtered.length === 0 && (
            <div className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
              {notes.length ? "No notes match your filters." : "No notes yet — open the map, tap a parcel and add one."}
            </div>
          )}
          {filtered.map((n) => (
            <article key={n.id} className="rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Link
                  to="/map"
                  search={{ parcel: n.parcel_id }}
                  className="group flex min-w-0 items-start gap-2"
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-parcel-noted" />
                  <div className="min-w-0">
                    <div className="truncate font-semibold group-hover:text-primary">{n.parcel_owner || "Unknown owner"}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {n.parcel_address || "No address"} · <span className="font-mono">PIN {n.parcel_id}</span>
                    </div>
                  </div>
                </Link>
                <div className="flex items-center gap-2">
                  <time className="font-mono text-[11px] text-muted-foreground">{new Date(n.created_at).toLocaleDateString()}</time>
                  <EditNote note={n} />
                  <button onClick={() => remove.mutate(n.id)} aria-label="Delete note" className="text-muted-foreground hover:text-destructive">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {n.body && <p className="mt-3 whitespace-pre-wrap text-sm">{n.body}</p>}
              {n.tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1">
                  {n.tags.map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}
                </div>
              )}
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
