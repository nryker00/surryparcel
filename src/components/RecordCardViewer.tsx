import { useEffect, useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { recordCardUrl } from "@/lib/parcels";

// Renders the county appraisal card PDF inside the app (pdf.js → canvas), so it
// works even where the browser's built-in PDF viewer or new tabs are blocked.
export function RecordCardViewer({ pin, open, onOpenChange }: { pin: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStatus("loading");
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
        pdfjs.GlobalWorkerOptions.workerSrc = worker;
        const res = await fetch(recordCardUrl(pin));
        if (!res.ok) throw new Error("card");
        const doc = await pdfjs.getDocument({ data: await res.arrayBuffer() }).promise;
        // wait for dialog content to mount
        while (!box.current && !cancelled) await new Promise((r) => setTimeout(r, 30));
        if (cancelled || !box.current) return;
        box.current.innerHTML = "";
        const width = box.current.clientWidth || 800;
        for (let i = 1; i <= doc.numPages; i++) {
          const page = await doc.getPage(i);
          const base = page.getViewport({ scale: 1 });
          const scale = (width / base.width) * (window.devicePixelRatio || 1);
          const vp = page.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = vp.width;
          canvas.height = vp.height;
          canvas.style.width = "100%";
          canvas.className = "mb-3 rounded border bg-card";
          await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp } as any).promise;
          if (cancelled) return;
          box.current?.appendChild(canvas);
        }
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, pin]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] max-w-4xl flex-col">
        <DialogHeader>
          <DialogTitle className="font-mono text-base">Property record card · {pin}</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {status === "loading" && (
            <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading card from the county…
            </p>
          )}
          {status === "error" && <p className="py-10 text-sm text-destructive">Couldn't load the record card right now.</p>}
          <div ref={box} />
        </div>
        <Button variant="outline" asChild>
          <a href={recordCardUrl(pin)} download={`record-card-${pin}.pdf`}>
            <Download className="h-4 w-4" /> Download PDF
          </a>
        </Button>
      </DialogContent>
    </Dialog>
  );
}
