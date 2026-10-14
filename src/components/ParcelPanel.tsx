import { compressImage } from "@/lib/compress-image";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ChevronDown, Copy, Download, PencilRuler, ExternalLink, FileText, FileUp, Flag, ImagePlus, Loader2, Trash2, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  COUNTY_TAX_BILL_URL,
  featureCenter,
  mailingAddress,
  money,
  propertyAddress,
  recordCardUrl,
  type ParcelFeature,
} from "@/lib/parcels";
import { SketchDialog } from "@/components/SketchDialog";
import { RecordCardViewer } from "@/components/RecordCardViewer";
import { NOTE_TAGS, photosQuery, reviewsQuery, type ParcelNote } from "@/lib/notes";
import { obxfQuery } from "@/lib/obxf";
import { cn } from "@/lib/utils";
import { enqueue, isNetworkError } from "@/lib/offline-queue";
import { EditNote } from "@/components/EditNote";

export function ParcelPanel({
  parcel,
  notes,
  onClose,
}: {
  parcel: ParcelFeature;
  notes: ParcelNote[];
  onClose: () => void;
}) {
  const p = parcel.properties;
  const addr = propertyAddress(p);
  const parcelNotes = notes.filter((n) => n.parcel_id === p.Parcel);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3 border-b px-4 pb-3 pt-4">
        <div className="min-w-0">
          <button
            type="button"
            className="flex items-center gap-1 font-mono text-xs text-primary hover:underline"
            onClick={() => { navigator.clipboard?.writeText(p.Parcel); toast.success("PIN copied"); }}
            title="Copy PIN"
          >
            PIN {p.Parcel} <Copy className="h-3 w-3" />
          </button>
          <h2 className="truncate font-display text-lg font-extrabold leading-tight">{p.Name1 || "Unknown owner"}</h2>
          {addr ? (
            <button
              type="button"
              className="flex max-w-full items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
              onClick={() => { navigator.clipboard?.writeText(addr); toast.success("Address copied"); }}
              title="Copy address"
            >
              <span className="truncate">{addr}</span> <Copy className="h-3 w-3 shrink-0" />
            </button>
          ) : (
            <p className="text-sm text-muted-foreground">No situs address</p>
          )}
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
          <X className="h-4 w-4" />
        </Button>
      </div>
      <Tabs defaultValue="info" className="flex min-h-0 flex-1 flex-col">
        <TabsList className="mx-4 mt-3 grid grid-cols-3">
          <TabsTrigger value="info">Info</TabsTrigger>
          <TabsTrigger value="notes">Notes {parcelNotes.length > 0 && `(${parcelNotes.length})`}</TabsTrigger>
          <TabsTrigger value="photos">Photos</TabsTrigger>
        </TabsList>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
          <TabsContent value="info"><InfoTab parcel={parcel} /></TabsContent>
          <TabsContent value="notes"><NotesTab parcel={parcel} notes={parcelNotes} /></TabsContent>
          <TabsContent value="photos"><PhotosTab parcelId={p.Parcel} /></TabsContent>
        </div>
      </Tabs>
    </div>
  );
}

function Row({ k, v, mono }: { k: string; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-4 border-b border-dashed py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{k}</span>
      <span className={cn("text-right font-medium", mono && "font-mono")}>{v ?? "—"}</span>
    </div>
  );
}

function ReviewToggle({ parcel }: { parcel: ParcelFeature }) {
  const p = parcel.properties;
  const qc = useQueryClient();
  const { data: reviews = [] } = useQuery(reviewsQuery);
  const existing = reviews.find((r) => r.parcel_id === p.Parcel);
  const toggle = useMutation({
    mutationFn: async () => {
      if (existing) {
        const { error } = await supabase.from("parcel_reviews").delete().eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("parcel_reviews").insert({
          parcel_id: p.Parcel,
          parcel_owner: p.Name1 ?? null,
          parcel_address: propertyAddress(p) || null,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reviews"] });
      toast.success(existing ? "Removed from review list" : "Tagged for review");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Button
      variant={existing ? "default" : "outline"}
      className={cn("w-full", existing && "bg-accent text-accent-foreground hover:bg-accent/90")}
      onClick={() => toggle.mutate()}
      disabled={toggle.isPending}
    >
      <Flag className="h-4 w-4" /> {existing ? "Tagged for review — tap to remove" : "Tag for review"}
    </Button>
  );
}

function ObxfBreakdown({ pin, total }: { pin: string; total: number }) {
  const { data, isLoading, isError } = useQuery({ ...obxfQuery(pin), enabled: total > 0 });
  const [open, setOpen] = useState(true);
  if (!total) return <p className="pt-1 text-xs text-muted-foreground">No outbuildings listed on record.</p>;
  if (isLoading)
    return (
      <p className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" /> Reading outbuildings from record card…
      </p>
    );
  if (isError || !data?.length)
    return <p className="pt-1 text-xs text-muted-foreground">Couldn't itemize outbuildings — check the record card.</p>;
  return (
    <div className="mt-2 space-y-1.5">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 text-left"
        aria-expanded={open}
      >
        <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
          {data.length} item{data.length > 1 ? "s" : ""} on record card
        </span>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              <th className="py-1 text-left font-normal">Code</th>
              <th className="py-1 text-left font-normal">Name</th>
              <th className="py-1 text-right font-normal">AYB</th>
              <th className="py-1 text-right font-normal">Value</th>
            </tr>
          </thead>
          <tbody>
            {data.map((it, i) => (
              <tr key={i} className="border-b border-dashed align-top last:border-0">
                <td className="py-1.5 pr-2 font-mono text-xs">
                  {it.code || (
                    <span className="flex items-center gap-1 text-[10px] font-medium uppercase text-red-600 dark:text-red-400" title="No OBXF Code Added">
                      <TriangleAlert className="h-3 w-3 shrink-0" /> No OBXF Code Added
                    </span>
                  )}
                </td>
                <td className="py-1.5 pr-2">{it.description}</td>
                <td className="py-1.5 text-right font-mono text-xs">{it.yearBuilt || "—"}</td>
                <td className="py-1.5 text-right font-mono">{money(it.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function InfoTab({ parcel }: { parcel: ParcelFeature }) {
  const p = parcel.properties;
  const [cardOpen, setCardOpen] = useState(false);
  return (
    <div className="space-y-5 pt-2">
      <ReviewToggle parcel={parcel} />
      <section>
        <h3 className="mb-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Ownership</h3>
        <Row k="Owner" v={p.Name1} />
        {p.Name2 && <Row k="Co-owner" v={p.Name2} />}
        <Row k="Mailing address" v={mailingAddress(p)} />
        <Row k="Property address" v={propertyAddress(p)} />
        <Row k="Township" v={p.Township} />
      </section>
      <section>
        <h3 className="mb-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Tax values</h3>
        <div className="rounded-lg bg-primary px-4 py-3 text-primary-foreground">
          <p className="font-mono text-[11px] uppercase tracking-widest opacity-80">Total assessed</p>
          <p className="font-mono text-2xl font-bold">{money(p.TotalAssessedValue)}</p>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {[
            ["Land", money(p.ParcelLandValue)],
            ["Building", money(p.ParcelBuildingValue)],
            ["OBXF", money(p.ParcelObxfValue)],
            ["Acreage", p.Calculated_Acreage != null ? `${p.Calculated_Acreage.toFixed(2)} ac` : "—"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-md border bg-muted/40 px-3 py-2">
              <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{k}</p>
              <p className="font-mono text-sm font-semibold">{v}</p>
            </div>
          ))}
        </div>
        <ObxfBreakdown pin={p.Parcel} total={p.ParcelObxfValue ?? 0} />
      </section>
      <section>
        <h3 className="mb-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Deed</h3>
        <Row k="Deed book / page" v={p.DeedBook ? `${p.DeedBook} / ${p.DeedPage ?? ""}` : null} mono />
        <Row k="Parcel number" v={p.Parcel} mono />
      </section>
      <div className="space-y-2">
        <Button
          className="w-full"
          onClick={() => {
            // On phones, open the card in its own tab; on desktop, show it in-app.
            if (window.matchMedia("(max-width: 767px)").matches) {
              window.open(recordCardUrl(p.Parcel), "_blank", "noopener");
            } else {
              setCardOpen(true);
            }
          }}
        >
          <ExternalLink className="h-4 w-4" /> View property record card
        </Button>
        <RecordCardViewer pin={p.Parcel} open={cardOpen} onOpenChange={setCardOpen} />
        <Button variant="outline" className="w-full md:hidden" asChild>
          <a href={`${recordCardUrl(p.Parcel)}&dl=1`} download={`record-card-${p.Parcel}.pdf`}>
            <Download className="h-4 w-4" /> Download record card to device
          </a>
        </Button>
        <AttachPdfButton parcelId={p.Parcel} />
        <Button variant="outline" className="w-full" asChild>
          <a
            href={(() => {
              const c = featureCenter(parcel);
              const addr = propertyAddress(p);
              return c
                ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${c[0]},${c[1]}`
                : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${addr ?? ""} Surry County NC`)}`;
            })()}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink className="h-4 w-4" /> Open Street View
          </a>
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" onClick={() => window.open(COUNTY_TAX_BILL_URL, "_blank", "noopener")}>
            Tax bills
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              navigator.clipboard?.writeText(p.Parcel);
              toast.success("Copied");
            }}
          >
            <Copy className="h-3.5 w-3.5" /> Copy PIN
          </Button>
        </div>
      </div>
    </div>
  );
}

function TagPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {NOTE_TAGS.map((t) => {
        const on = value.includes(t);
        return (
          <button
            key={t}
            type="button"
            onClick={() => onChange(on ? value.filter((x) => x !== t) : [...value, t])}
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
              on ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {t}
          </button>
        );
      })}
    </div>
  );
}

function NotesTab({ parcel, notes }: { parcel: ParcelFeature; notes: ParcelNote[] }) {
  const qc = useQueryClient();
  const p = parcel.properties;
  const [body, setBody] = useState("");
  const [tags, setTags] = useState<string[]>([]);

  const add = useMutation({
    mutationFn: async (): Promise<"saved" | "queued"> => {
      const c = featureCenter(parcel);
      const payload = {
        parcel_id: p.Parcel,
        parcel_owner: p.Name1 ?? null,
        parcel_address: propertyAddress(p),
        lat: c?.[0] ?? null,
        lng: c?.[1] ?? null,
        body: body.trim(),
        tags,
      };
      try {
        if (!navigator.onLine) throw new Error("offline");
        const { error } = await supabase.from("parcel_notes").insert(payload);
        if (error) throw error;
        return "saved";
      } catch (e) {
        if (!isNetworkError(e)) throw e;
        await enqueue({ kind: "note", payload });
        return "queued";
      }
    },
    onSuccess: (r) => {
      setBody("");
      setTags([]);
      qc.invalidateQueries({ queryKey: ["notes"] });
      if (r === "queued") toast("No signal — note saved on this device and will upload automatically");
      else toast.success("Note saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("parcel_notes").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notes"] }),
  });

  return (
    <div className="space-y-4 pt-2">
      <form
        className="space-y-2 rounded-lg border bg-muted/50 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim() || tags.length) add.mutate();
        }}
      >
        <Textarea placeholder="Add a note about this parcel…" value={body} onChange={(e) => setBody(e.target.value)} rows={3} />
        <TagPicker value={tags} onChange={setTags} />
        <Button type="submit" size="sm" disabled={add.isPending || (!body.trim() && !tags.length)}>
          {add.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save note
        </Button>
      </form>
      {notes.length === 0 && <p className="text-sm text-muted-foreground">No notes for this parcel yet.</p>}
      {notes.map((n) => (
        <article key={n.id} className="rounded-lg border bg-card p-3">
          <div className="flex items-start justify-between gap-2">
            <time className="font-mono text-[11px] text-muted-foreground">{new Date(n.created_at).toLocaleString()}</time>
            <div className="flex items-center gap-1">
              <EditNote note={n} />
              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => remove.mutate(n.id)} aria-label="Delete note">
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
          {n.body && <p className="mt-1 whitespace-pre-wrap text-sm">{n.body}</p>}
          {n.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {n.tags.map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

function PhotosTab({ parcelId }: { parcelId: string }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const { data: photos = [], isLoading } = useQuery(photosQuery(parcelId));
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);

  const [sketching, setSketching] = useState(false);
  const upload = async (files: FileList | File[] | null) => {
    if (!files?.length) return;
    setUploading(true);
    const list = await Promise.all(Array.from(files).map((f) => compressImage(f)));
    const queueRest = async (from: number) => {
      for (const file of list.slice(from)) {
        await enqueue({ kind: "photo", parcel_id: parcelId, blob: file, ext: file.name.split(".").pop() || "jpg", type: file.type });
      }
      toast("No signal — photo saved on this device and will upload automatically");
    };
    let i = 0;
    try {
      if (!navigator.onLine) return await queueRest(0);
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      for (; i < list.length; i++) {
        const file = list[i]!;
        const ext = file.name.split(".").pop() || "jpg";
        const path = `${u.user.id}/${parcelId}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage.from("parcel-photos").upload(path, file, { contentType: file.type });
        if (error) throw error;
        const { error: e2 } = await supabase.from("parcel_photos").insert({ parcel_id: parcelId, storage_path: path });
        if (e2) throw e2;
      }
      toast.success("Photo uploaded");
      qc.invalidateQueries({ queryKey: ["photos"] });
    } catch (e) {
      if (isNetworkError(e)) await queueRest(i);
      else toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
      if (camera.current) camera.current.value = "";
    }
  };

  const remove = async (id: string, path: string) => {
    await supabase.storage.from("parcel-photos").remove([path]);
    await supabase.from("parcel_photos").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["photos"] });
  };

  const [downloading, setDownloading] = useState<string | null>(null);
  const download = async (ph: { id: string; storage_path: string; url?: string | null | undefined }) => {
    setDownloading(ph.id);
    try {
      // Fetch the file as a blob so the browser saves it instead of opening it.
      const res = await fetch(ph.url!);
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      const ext = ph.storage_path.split(".").pop() || "jpg";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `parcel-${parcelId}-${ph.id.slice(0, 8)}.${ext}`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Download failed");
    } finally {
      setDownloading(null);
    }
  };

  const downloadAll = async () => {
    for (const ph of photos) {
      if (ph.url) await download(ph);
    }
  };

  return (
    <div className="space-y-3 pt-2">
      <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => upload(e.target.files)} />
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => camera.current?.click()} disabled={uploading}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />} Take photo
        </Button>
        <Button variant="outline" onClick={() => input.current?.click()} disabled={uploading}>
          <ImagePlus className="h-4 w-4" /> Upload
        </Button>
        <Button variant="outline" className="col-span-2" onClick={() => setSketching(true)} disabled={uploading}>
          <PencilRuler className="h-4 w-4" /> Draw area sketch
        </Button>
      </div>
      <SketchDialog open={sketching} onOpenChange={setSketching} parcelId={parcelId} onSave={(f) => upload([f])} />
      {isLoading && <p className="text-sm text-muted-foreground">Loading photos…</p>}
      {!isLoading && photos.length === 0 && <p className="text-sm text-muted-foreground">No photos yet.</p>}
      {photos.length > 1 && (
        <Button variant="outline" size="sm" className="w-full" onClick={downloadAll} disabled={downloading !== null}>
          {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Download all ({photos.length})
        </Button>
      )}
      <div className="grid grid-cols-2 gap-2">
        {photos.map((ph) => (
          <div key={ph.id} className="group relative aspect-square overflow-hidden rounded-md border bg-muted">
            {ph.url && isPdf(ph.storage_path) ? (
              <a href={ph.url} target="_blank" rel="noopener noreferrer" className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-xs text-muted-foreground hover:text-primary">
                <FileText className="h-8 w-8" />
                <span className="font-medium">{ph.caption || "PDF document"}</span>
                <span className="font-mono text-[10px]">{new Date(ph.created_at).toLocaleDateString()}</span>
              </a>
            ) : ph.url && (
              <button className="h-full w-full" onClick={() => setViewing(ph.id)}>
                <img src={ph.url} alt="Parcel photo" className="h-full w-full object-cover" loading="lazy" />
              </button>
            )}
            <button
              onClick={() => remove(ph.id, ph.storage_path)}
              aria-label="Delete photo"
              className="absolute right-1 top-1 rounded bg-card/90 p-1 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => download(ph)}
              disabled={downloading === ph.id}
              aria-label="Download photo"
              className="absolute bottom-1 right-1 rounded bg-card/90 p-1 text-muted-foreground hover:text-primary"
            >
              {downloading === ph.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            </button>
          </div>
        ))}
      </div>
      {viewing && (() => {
        const ph = photos.find((x) => x.id === viewing);
        if (!ph?.url) return null;
        return (
          <div className="fixed inset-0 z-[2000] grid place-items-center bg-ink/90 p-4" onClick={() => setViewing(null)}>
            <img src={ph.url} alt="Parcel photo full size" className="max-h-full max-w-full rounded" />
            <button
              onClick={(e) => {
                e.stopPropagation();
                download(ph);
              }}
              aria-label="Download photo"
              className="absolute bottom-6 right-6 flex items-center gap-2 rounded-md bg-card px-3 py-2 text-sm font-medium text-foreground shadow"
            >
              {downloading === ph.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download
            </button>
          </div>
        );
      })()}
    </div>
  );
}

const isPdf = (path: string) => path.toLowerCase().endsWith(".pdf");

// Attach an annotated property record card (or any PDF) to this parcel's files.
function AttachPdfButton({ parcelId }: { parcelId: string }) {
  const qc = useQueryClient();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const attach = async (file: File | undefined) => {
    if (!file) return;
    if (file.type !== "application/pdf" && !isPdf(file.name)) {
      toast.error("Please choose a PDF file");
      return;
    }
    setBusy(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const path = `${u.user.id}/${parcelId}/${crypto.randomUUID()}.pdf`;
      const { error } = await supabase.storage.from("parcel-photos").upload(path, file, { contentType: "application/pdf" });
      if (error) throw error;
      const { error: e2 } = await supabase
        .from("parcel_photos")
        .insert({ parcel_id: parcelId, storage_path: path, caption: "Annotated record card" });
      if (e2) throw e2;
      toast.success("Annotated card attached to this parcel");
      qc.invalidateQueries({ queryKey: ["photos"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  };
  return (
    <>
      <input ref={ref} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => attach(e.target.files?.[0])} />
      <Button variant="outline" className="w-full" onClick={() => ref.current?.click()} disabled={busy}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} Attach annotated card (PDF)
      </Button>
    </>
  );
}
