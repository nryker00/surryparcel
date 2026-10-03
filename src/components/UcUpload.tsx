import { useRef, useState } from "react";
import { HardHat, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { parseUcCsv } from "@/lib/uc-csv";

export function UcUpload() {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const onFile = async (file: File) => {
    setBusy(true);
    try {
      const rows = parseUcCsv(await file.text());
      if (!rows.length) throw new Error("No parcel numbers found in that file.");
      if (!confirm(`Replace the under-construction list with ${rows.length} parcels?`)) return;
      const del = await supabase.from("uc_scan").delete().neq("parcel_id", "");
      if (del.error) throw del.error;
      const now = new Date().toISOString();
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await supabase.from("uc_scan").insert(
          rows.slice(i, i + 500).map((r) => ({ parcel_id: r.pin, is_uc: true, uc_detail: r.detail, checked_at: now, seen_at: now })),
        );
        if (error) throw error;
      }
      toast.success(`Uploaded ${rows.length} under-construction parcels.`);
      window.dispatchEvent(new Event("uc-updated"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <>
      <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      <Button size="sm" variant="secondary" className="shadow-panel" disabled={busy} onClick={() => input.current?.click()} title="Upload under-construction CSV">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <HardHat className="h-4 w-4" />}
        <span className="hidden sm:inline">Upload UC list</span>
      </Button>
    </>
  );
}
