import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { TracyRunDialog } from "@/components/TracyRunDialog";
import { AsphaltCatcherDialog } from "@/components/AsphaltCatcherDialog";
import { History, LogOut, Map as MapIcon, NotebookPen } from "lucide-react";
import surrySeal from "@/assets/surry-seal.png";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { SyncStatus } from "@/components/SyncStatus";

export function AppHeader() {
  const navigate = useNavigate();
  const [game, setGame] = useState(false);
  const [asphalt, setAsphalt] = useState(false);
  const taps = useRef<number[]>([]);
  const lastTap = useRef(0);
  useEffect(() => {
    let typed = "";
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      typed = (typed + e.key.toLowerCase()).slice(-7);
      if (typed.endsWith("tracy")) setGame(true);
      if (typed === "asphalt") setAsphalt(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const tab =
    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold text-ink-foreground/75 transition-colors hover:text-ink-foreground";
  return (
    <header className="z-[1000] flex h-14 shrink-0 items-center justify-between gap-2 bg-ink px-3 text-ink-foreground sm:px-5">
      <TracyRunDialog open={game} onOpenChange={setGame} />
      <AsphaltCatcherDialog open={asphalt} onOpenChange={setAsphalt} />
      <div className="flex items-center gap-2 font-display text-base font-extrabold tracking-tight">
        <img
          src={surrySeal}
          alt="Seal of Surry County, North Carolina"
          className="h-7 w-7 cursor-default rounded-full bg-white object-contain"
          onClick={() => {
            const now = Date.now();
            taps.current = [...taps.current.filter((t) => now - t < 2500), now];
            window.clearTimeout(lastTap.current);
            lastTap.current = window.setTimeout(() => {
              const n = taps.current.length;
              taps.current = [];
              if (n >= 7) setAsphalt(true);
              else if (n >= 5) setGame(true);
            }, 600);
          }}
        />
        <Link to="/">Surry County Tax Office</Link>
      </div>
      <nav className="flex items-center gap-1">
        <SyncStatus />
        <Link to="/map" className={tab} activeProps={{ className: "bg-ink-foreground/15 !text-ink-foreground" }}>
          <MapIcon className="h-4 w-4" /> Map
        </Link>
        <Link to="/notes" className={tab} activeProps={{ className: "bg-ink-foreground/15 !text-ink-foreground" }}>
          <NotebookPen className="h-4 w-4" /> Notes
        </Link>
        <Link to="/history" className={tab} activeProps={{ className: "bg-ink-foreground/15 !text-ink-foreground" }}>
          <History className="h-4 w-4" /> <span className="hidden sm:inline">History</span>
        </Link>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Sign out"
          className="text-ink-foreground/75 hover:bg-ink-foreground/15 hover:text-ink-foreground"
          onClick={async () => {
            await supabase.auth.signOut();
            navigate({ to: "/auth" });
          }}
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </nav>
    </header>
  );
}
