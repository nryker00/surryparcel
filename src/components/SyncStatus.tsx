import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CloudOff, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { flushQueue, listQueue, onQueueChange } from "@/lib/offline-queue";

/** Header pill showing offline status / items waiting to upload; auto-syncs when back online. */
export function SyncStatus() {
  const qc = useQueryClient();
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const refresh = () => listQueue().then((q) => setPending(q.length)).catch(() => {});
    const sync = async () => {
      setOnline(navigator.onLine);
      const n = await flushQueue();
      if (n) {
        toast.success(`Uploaded ${n} saved item${n === 1 ? "" : "s"}`);
        qc.invalidateQueries({ queryKey: ["notes"] });
        qc.invalidateQueries({ queryKey: ["photos"] });
      }
      refresh();
    };
    const off = () => setOnline(false);
    sync();
    const unsub = onQueueChange(() => { refresh(); void sync(); });
    window.addEventListener("online", sync);
    window.addEventListener("offline", off);
    const t = setInterval(sync, 30000);
    return () => {
      unsub();
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", off);
      clearInterval(t);
    };
  }, [qc]);

  if (online && !pending) return null;
  return (
    <button
      onClick={() => flushQueue().then(() => listQueue().then((q) => setPending(q.length)))}
      className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground"
      title="Items saved on this device will upload when you have signal"
    >
      {online ? <RefreshCw className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
      {online ? "" : "Offline"}
      {pending > 0 && ` ${pending} waiting`}
    </button>
  );
}
